import type { TropDeckApi } from '../main/preload';

declare global {
  interface Window {
    tropdeck: TropDeckApi;
  }
}

export {};
