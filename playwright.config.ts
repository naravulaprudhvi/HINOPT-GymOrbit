import {defineConfig} from '@playwright/test'
export default defineConfig({testDir:'e2e',workers:1,timeout:60000,use:{baseURL:'http://localhost:3000',channel:process.env.PLAYWRIGHT_CHANNEL||'chrome',trace:'retain-on-failure'},webServer:{command:'npm run start -- -H 127.0.0.1',url:'http://localhost:3000',reuseExistingServer:true,timeout:120000}})
