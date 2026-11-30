import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./e2e',workers:1,retries:0,timeout:30000,reporter:'line',
  use:{baseURL:'http://127.0.0.1:8120',browserName:'chromium',serviceWorkers:'block'},
  webServer:{command:'node e2e/static-demo.mjs',url:'http://127.0.0.1:8120',reuseExistingServer:false,timeout:10000},
});
