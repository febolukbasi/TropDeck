# TropDeck firmware for Raspberry Pi Pico H + Pimoroni Pico RGB Keypad Base
# CircuitPython 9 or newer. Needs only the adafruit_hid folder in CIRCUITPY/lib.
#
# With the TropDeck app open:   key presses go to the app over USB, and the app
#                                sets every key's colour to match your buttons.
# With the app closed:           the pad still works on its own as a keyboard,
#                                sending F13-F24 and Ctrl+Shift+F13-F16.
#
# Messages to the app:   TROPDECK HELLO keys=16 rows=4 cols=4 fw=2 | PONG (reply to every PING)
#                        KEY <n> DOWN | KEY <n> UP
# Messages from the app: PING | LEDS <16 x RRGGBB> | LED <n> <RRGGBB> | BRI <1-31>

import time
import board
import busio
import digitalio
import usb_cdc
import usb_hid
from adafruit_hid.keyboard import Keyboard
from adafruit_hid.keycode import Keycode as K

FW_VERSION = 2  # 2: answers every PING with PONG, so the app notices a dead connection
ROWS, COLS = 4, 4
NUM_KEYS = ROWS * COLS
APP_TIMEOUT = 3.0  # seconds without a PING before the pad goes back to keyboard mode

# Keys sent when the app is not running (key 0 is top-left, reading left to right)
FALLBACK = [
    (K.F13,), (K.F14,), (K.F15,), (K.F16,),
    (K.F17,), (K.F18,), (K.F19,), (K.F20,),
    (K.F21,), (K.F22,), (K.F23,), (K.F24,),
    (K.CONTROL, K.SHIFT, K.F13), (K.CONTROL, K.SHIFT, K.F14),
    (K.CONTROL, K.SHIFT, K.F15), (K.CONTROL, K.SHIFT, K.F16),
]

# ---- LEDs: 16 APA102s on SPI (SCK GP18, MOSI GP19, CS GP17) -----------------
cs = digitalio.DigitalInOut(board.GP17)
cs.direction = digitalio.Direction.OUTPUT
cs.value = False  # keep LOW: this enables the LED level shifter on the keypad
spi = busio.SPI(board.GP18, MOSI=board.GP19)
while not spi.try_lock():
    pass
spi.configure(baudrate=4_000_000)
spi.unlock()

colors = [(0, 0, 0)] * NUM_KEYS
brightness = 8  # 1-31
_frame = bytearray(4 + NUM_KEYS * 4 + 4)


def show(override=None):
    """Pushes colours to the LEDs. override: {key: (r, g, b)} drawn on top."""
    i = 4
    for n in range(NUM_KEYS):
        r, g, b = override.get(n, colors[n]) if override else colors[n]
        _frame[i] = 0xE0 | brightness
        _frame[i + 1] = b
        _frame[i + 2] = g
        _frame[i + 3] = r
        i += 4
    for j in range(4):
        _frame[i + j] = 0xFF
    while not spi.try_lock():
        pass
    try:
        spi.write(_frame)
    finally:
        spi.unlock()


def hex_rgb(text):
    v = int(text, 16)
    return ((v >> 16) & 0xFF, (v >> 8) & 0xFF, v & 0xFF)


def idle_colours():
    # A soft TropVerse-style teal-to-orange gradient while the app is closed
    out = []
    for n in range(NUM_KEYS):
        t = n / (NUM_KEYS - 1)
        out.append((int(40 + 200 * t), int(160 - 60 * t), int(140 - 100 * t)))
    return out


# ---- keypad: 16 buttons behind a TCA9555 I/O expander on I2C (GP4/GP5) -------
i2c = None
TCA_ADDR = 0x20
_in = bytearray(2)


def read_keys():
    """Returns a 16-bit mask, bit n set while key n is pressed."""
    while not i2c.try_lock():
        pass
    try:
        i2c.writeto_then_readfrom(TCA_ADDR, b"\x00", _in)
    finally:
        i2c.unlock()
    return ~(_in[0] | (_in[1] << 8)) & 0xFFFF  # buttons pull low when pressed



# ---- start-up: lights first, then the keypad --------------------------------
# All 16 keys RED = the Pico can't talk to the keypad (usually: Pico not pushed
# all the way into its sockets). The exact error is printed on the serial console.
colors = idle_colours()
show()


def fail(what, err):
    global colors
    colors = [(255, 0, 0)] * NUM_KEYS
    show()
    while True:
        print("TropDeck problem:", what, "-", err)
        time.sleep(2)


try:
    i2c = busio.I2C(board.GP5, board.GP4, frequency=400_000)
    read_keys()
except Exception as e:
    fail("keypad not found (check the Pico is pushed all the way in)", e)

try:
    kbd = Keyboard(usb_hid.devices)
except Exception as e:
    fail("USB keyboard not ready (unplug and plug in again)", e)


# ---- serial link to the app ---------------------------------------------------
serial = usb_cdc.console
rx = bytearray()
last_ping = -100.0
said_hello = False


def send(line):
    if serial is not None:
        try:
            serial.write((line + "\r\n").encode())
        except Exception:
            pass


def app_alive():
    return time.monotonic() - last_ping < APP_TIMEOUT


def handle(line):
    global last_ping, brightness, said_hello
    parts = line.split()
    if not parts:
        return
    cmd = parts[0].upper()
    if cmd == "PING":
        if not app_alive():
            said_hello = False
        last_ping = time.monotonic()
        if not said_hello:
            send("TROPDECK HELLO keys=%d rows=%d cols=%d fw=%d" % (NUM_KEYS, ROWS, COLS, FW_VERSION))
            said_hello = True
        send("PONG")
    elif cmd == "LEDS" and len(parts) == 2 and len(parts[1]) == NUM_KEYS * 6:
        for n in range(NUM_KEYS):
            colors[n] = hex_rgb(parts[1][n * 6:n * 6 + 6])
        show()
    elif cmd == "LED" and len(parts) == 3:
        n = int(parts[1])
        if 0 <= n < NUM_KEYS:
            colors[n] = hex_rgb(parts[2])
            show()
    elif cmd == "BRI" and len(parts) == 2:
        brightness = max(1, min(31, int(parts[1])))
        show()


def poll_serial():
    global rx
    if serial is None or not serial.in_waiting:
        return
    rx += serial.read(serial.in_waiting)
    while b"\n" in rx:
        raw, _, rest = rx.partition(b"\n")
        rx = bytearray(rest)
        try:
            handle(raw.decode().strip())
        except Exception:
            pass  # a garbled line never crashes the pad
    if len(rx) > 512:
        rx = bytearray()


# ---- main loop ----------------------------------------------------------------
colors = idle_colours()
show()
previous = 0
was_alive = False

while True:
    poll_serial()
    alive = app_alive()
    if was_alive and not alive:
        colors = idle_colours()  # app closed: back to stand-alone colours
        show()
    was_alive = alive

    state = read_keys()
    changed = state ^ previous
    if changed:
        for n in range(NUM_KEYS):
            bit = 1 << n
            if not changed & bit:
                continue
            down = bool(state & bit)
            if alive:
                send("KEY %d %s" % (n, "DOWN" if down else "UP"))
            elif down:
                kbd.send(*FALLBACK[n])
        # brief white flash under held keys so every press feels acknowledged
        held = {n: (255, 255, 255) for n in range(NUM_KEYS) if state & (1 << n)}
        show(held)
        previous = state
    time.sleep(0.005)
