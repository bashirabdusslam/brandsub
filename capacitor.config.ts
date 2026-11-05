import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
    appId: 'com.brandsub.app',
    appName: 'BrandSub',
    webDir: 'dist',
    plugins: {
        SystemBars: {
            insetsHandling: 'css',
            initialViewportFitValueHint: 'cover',
            style: 'DARK',
            hidden: false,
        },
        PushNotifications: {
            presentationOptions: ["badge", "sound", "alert"]
        }
    }
};
export default config;
