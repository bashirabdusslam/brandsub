package com.brandsub.app;

import android.content.Context;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BrandSubTheme")
public class BrandSubThemePlugin extends Plugin {
    private String currentColor = "#0F172A";

    @Override
    public void load() {
        String saved = getContext().getSharedPreferences("brandsub_theme", Context.MODE_PRIVATE)
            .getString("system_color", "#0F172A");
        if (saved != null && saved.matches("^#[0-9a-fA-F]{6}$")) currentColor = saved;
        getActivity().runOnUiThread(this::paintSystemArea);
    }

    @PluginMethod
    public void setTheme(PluginCall call) {
        String color = call.getString("color");
        if (color == null || !color.matches("^#[0-9a-fA-F]{6}$")) {
            call.reject("A six-digit hex color is required.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            currentColor = color;
            getContext().getSharedPreferences("brandsub_theme", Context.MODE_PRIVATE)
                .edit().putString("system_color", currentColor).apply();
            paintSystemArea();
            call.resolve();
        });
    }

    private double linear(int channel) {
        double c = channel / 255.0;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    @SuppressWarnings("deprecation")
    private void paintSystemArea() {
        Window window = getActivity().getWindow();
        View decor = window.getDecorView();
        int color = Color.parseColor(currentColor);
        double luminance = 0.2126 * linear(Color.red(color))
            + 0.7152 * linear(Color.green(color)) + 0.0722 * linear(Color.blue(color));
        boolean darkIcons = luminance > 0.179;
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        controller.setAppearanceLightStatusBars(darkIcons);
        controller.setAppearanceLightNavigationBars(darkIcons);
        // Capacitor's native safe-area padding is outside the WebView on old WebViews.
        decor.setBackgroundColor(color);
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
    }

    @Override
    protected void handleOnResume() {
        // Reapply after Android restores system UI styling on app resume.
        getActivity().getWindow().getDecorView().post(this::paintSystemArea);
    }
}
