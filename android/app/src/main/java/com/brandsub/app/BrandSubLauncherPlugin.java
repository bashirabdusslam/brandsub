package com.brandsub.app;

import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "BrandSubLauncher")
public class BrandSubLauncherPlugin extends Plugin {
    private static final String[] ALIASES = {
        "BrandSubLauncher", "DataSubLauncher", "AlrahuzDataLauncher"
    };
    private static final String DATASUB = "f87b5679-ed59-4683-847a-e73213479048";
    private static final String ALRAHUZ = "3d079e33-6021-4d3c-8f2c-1f9a8873dee1";

    private boolean isEnabled(PackageManager pm, ComponentName component)
        throws PackageManager.NameNotFoundException {
        int state = pm.getComponentEnabledSetting(component);
        if (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) {
            return pm.getActivityInfo(component, PackageManager.MATCH_DISABLED_COMPONENTS).enabled;
        }
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    @PluginMethod
    public void selectProvider(PluginCall call) {
        String businessId = call.getString("businessId");
        if (businessId == null || !businessId.matches(
            "(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")) {
            call.reject("A valid business ID is required.");
            return;
        }
        final int selected = DATASUB.equalsIgnoreCase(businessId) ? 1
            : ALRAHUZ.equalsIgnoreCase(businessId) ? 2 : 0;
        getActivity().runOnUiThread(() -> {
            try {
                PackageManager pm = getContext().getPackageManager();
                String packageName = getContext().getPackageName();
                ComponentName[] components = new ComponentName[ALIASES.length];
                boolean[] enabled = new boolean[ALIASES.length];
                boolean changed = false;
                // Validate every alias before changing any component.
                for (int i = 0; i < ALIASES.length; i++) {
                    components[i] = new ComponentName(packageName, packageName + "." + ALIASES[i]);
                    pm.getActivityInfo(components[i], PackageManager.MATCH_DISABLED_COMPONENTS);
                    enabled[i] = isEnabled(pm, components[i]);
                    if (enabled[i] != (i == selected)) changed = true;
                }
                if (changed) {
                    if (Build.VERSION.SDK_INT >= 33) {
                        applyBatch(pm, components, selected);
                    } else {
                        // Enable the destination first, so a launcher always remains available.
                        pm.setComponentEnabledSetting(components[selected],
                            PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
                        for (int i = 0; i < components.length; i++) {
                            if (i != selected) pm.setComponentEnabledSetting(components[i],
                                PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
                        }
                    }
                }
                JSObject result = new JSObject();
                result.put("success", true);
                result.put("changed", changed);
                result.put("launcher", ALIASES[selected]);
                result.put("supported", selected != 0);
                call.resolve(result);
            } catch (Exception error) {
                // Keep the destination enabled if an older launcher refuses a switch.
                call.reject("Could not update the launcher icon.", error);
            }
        });
    }

    @android.annotation.TargetApi(33)
    private void applyBatch(PackageManager pm, ComponentName[] components, int selected) {
        List<PackageManager.ComponentEnabledSetting> settings = new ArrayList<>();
        for (int i = 0; i < components.length; i++) {
            settings.add(new PackageManager.ComponentEnabledSetting(components[i],
                i == selected ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                    : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.DONT_KILL_APP));
        }
        pm.setComponentEnabledSettings(settings);
    }
}
