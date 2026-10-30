package com.brandsub.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import com.android.installreferrer.api.InstallReferrerClient;
import com.android.installreferrer.api.InstallReferrerStateListener;
import com.android.installreferrer.api.ReferrerDetails;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "BrandSubInstallReferrer")
public class BrandSubInstallReferrerPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences("brandsub_install_referrer_v1", Context.MODE_PRIVATE);
    }
    private long installTime() {
        try {
            return getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0).firstInstallTime;
        } catch (Exception ignored) { return -1; }
    }
    private JSObject result(String status, String slug, boolean consumed) {
        JSObject value = new JSObject();
        value.put("status", status);
        value.put("providerSlug", slug == null ? "" : slug);
        value.put("consumed", consumed);
        return value;
    }
    private String providerSlug(String raw) {
        if (raw == null || raw.length() > 4096) return "";
        try {
            Uri uri = Uri.parse("https://brandsub.invalid/?" + raw);
            List<String> values = uri.getQueryParameters("provider");
            if (values.size() != 1) return "";
            String slug = values.get(0);
            return slug != null && slug.matches("^[a-z0-9][a-z0-9_-]{0,79}$") ? slug : "";
        } catch (Exception ignored) { return ""; }
    }

    @PluginMethod
    public void getProvider(PluginCall call) {
        long epoch = installTime();
        SharedPreferences saved = preferences();
        if (epoch > 0 && saved.getLong("checked_install", -2) == epoch) {
            call.resolve(result("cached", saved.getString("provider_slug", ""),
                saved.getLong("consumed_install", -2) == epoch));
            return;
        }
        main.post(() -> new Attempt(call, epoch).start());
    }

    @PluginMethod
    public void markApplied(PluginCall call) {
        String slug = call.getString("providerSlug", "");
        SharedPreferences saved = preferences();
        long epoch = installTime();
        if (epoch <= 0 || saved.getLong("checked_install", -2) != epoch
            || slug.isEmpty() || !slug.equals(saved.getString("provider_slug", ""))) {
            call.reject("Install provider has not been confirmed.");
            return;
        }
        saved.edit().putLong("consumed_install", epoch).apply();
        JSObject response = new JSObject();
        response.put("success", true);
        call.resolve(response);
    }

    private class Attempt implements InstallReferrerStateListener {
        final PluginCall call;
        final long epoch;
        final AtomicBoolean completed = new AtomicBoolean(false);
        InstallReferrerClient client;
        final Runnable timeout = () -> finish("timeout", "", false);
        Attempt(PluginCall call, long epoch) { this.call = call; this.epoch = epoch; }
        void start() {
            main.postDelayed(timeout, 6000);
            try {
                client = InstallReferrerClient.newBuilder(getContext()).build();
                client.startConnection(this);
            } catch (Exception ignored) { finish("unavailable", "", false); }
        }
        void finish(String status, String slug, boolean cache) {
            if (!completed.compareAndSet(false, true)) return;
            if (cache && epoch > 0) {
                preferences().edit().putLong("checked_install", epoch)
                    .putString("provider_slug", slug).remove("consumed_install").apply();
            }
            main.post(() -> {
                main.removeCallbacks(timeout);
                if (client != null) {
                    try { client.endConnection(); } catch (Exception ignored) {}
                }
                call.resolve(result(status, slug, false));
            });
        }
        @Override
        public void onInstallReferrerSetupFinished(int responseCode) {
            if (completed.get()) return;
            if (responseCode != InstallReferrerClient.InstallReferrerResponse.OK) {
                finish(responseCode == InstallReferrerClient.InstallReferrerResponse.FEATURE_NOT_SUPPORTED
                    ? "unsupported" : "unavailable", "", false);
                return;
            }
            try {
                worker.execute(() -> {
                    if (completed.get()) return;
                    try {
                        ReferrerDetails details = client.getInstallReferrer();
                        finish("ok", providerSlug(details.getInstallReferrer()), true);
                    } catch (Exception ignored) { finish("unavailable", "", false); }
                });
            } catch (Exception ignored) { finish("unavailable", "", false); }
        }
        @Override
        public void onInstallReferrerServiceDisconnected() {
            finish("unavailable", "", false);
        }
    }
    @Override
    protected void handleOnDestroy() { worker.shutdownNow(); }
}
