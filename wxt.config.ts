import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
    srcDir: 'src',
    modules: ['@wxt-dev/module-vue'],
    manifest: {
        name: 'Indeed Job Assistant',
        description: 'AI-powered Indeed job search assistant — scrape, evaluate, draft, and apply.',
        version: '0.1.0',
        permissions: ['storage', 'alarms', 'tabs', 'sidePanel', 'activeTab'],
        host_permissions: ['*://*.indeed.com/*'],
        side_panel: {
            default_path: 'sidepanel.html',
        },
        action: {
            default_title: 'Indeed Job Assistant',
        },
    },
    vite: () => ({
        plugins: [tailwindcss()],
    }),
});
