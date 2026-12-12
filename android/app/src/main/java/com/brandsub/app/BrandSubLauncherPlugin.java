package com.brandsub.app;

import android.content.ComponentName;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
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
    // Index 0 is the official BrandSub launcher and the fallback for every other business.
    private static final String[] NAMED_ALIASES = {
        "BrandSubLauncher", "DataSubLauncher", "AlrahuzDataLauncher"
    };
    private static final String DATASUB = "f87b5679-ed59-4683-847a-e73213479048";
    private static final String ALRAHUZ = "3d079e33-6021-4d3c-8f2c-1f9a8873dee1";
    // Provider launchers added to the manifest as ".Provider<business id without dashes>Launcher".
    private static final String PROVIDER_PREFIX = "Provider";
    private static final String PROVIDER_SUFFIX = "Launcher";

    private boolean isEnabled(PackageManager pm, ComponentName component)
        throws PackageManager.NameNotFoundException {
        int state = pm.getComponentEnabledSetting(component);
        if (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT) {
            return pm.getActivityInfo(component, PackageManager.MATCH_DISABLED_COMPONENTS).enabled;
        }
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    }

    /** The named launchers plus every ".Provider<id>Launcher" alias declared in the manifest. */
    private List<String> launcherAliases(PackageManager pm, String packageName)
        throws PackageManager.NameNotFoundException {
        List<String> aliases = new ArrayList<>();
        for (String name : NAMED_ALIASES) aliases.add(name);
        PackageInfo info = pm.getPackageInfo(packageName,
            PackageManager.GET_ACTIVITIES | PackageManager.MATCH_DISABLED_COMPONENTS);
        if (info.activities != null) {
            String prefix = packageName + "." + PROVIDER_PREFIX;
            for (ActivityInfo activity : info.activities) {
                String name = activity.name;
                if (name != null && name.startsWith(prefix) && name.endsWith(PROVIDER_SUFFIX)
                    && name.substring(prefix.length(), name.length() - PROVIDER_SUFFIX.length())
                        .matches("^[0-9a-f]{32}$")) {
                    aliases.add(name.substring(packageName.length() + 1));
                }
            }
        }
        return aliases;
    }

    @PluginMethod
    public void selectProvider(PluginCall call) {
        String businessId = call.getString("businessId");
        if (businessId == null || !businessId.matches(
            "(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")) {
            call.reject("A valid business ID is required.");
            return;
        }
        final String providerAlias = PROVIDER_PREFIX
            + businessId.replace("-", "").toLowerCase() + PROVIDER_SUFFIX;
        getActivity().runOnUiThread(() -> {
            try {
                PackageManager pm = getContext().getPackageManager();
                String packageName = getContext().getPackageName();
                List<String> aliases = launcherAliases(pm, packageName);
                int selected = DATASUB.equalsIgnoreCase(businessId) ? 1
                    : ALRAHUZ.equalsIgnoreCase(businessId) ? 2 : 0;
                if (selected == 0) {
                    int provider = aliases.indexOf(providerAlias);
                    if (provider > 0) selected = provider;
                }
                ComponentName[] components = new ComponentName[aliases.size()];
                boolean changed = false;
                // Validate every alias before changing any component.
                for (int i = 0; i < components.length; i++) {
                    components[i] = new ComponentName(packageName, packageName + "." + aliases.get(i));
                    pm.getActivityInfo(components[i], PackageManager.MATCH_DISABLED_COMPONENTS);
                    if (isEnabled(pm, components[i]) != (i == selected)) changed = true;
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
                result.put("launcher", aliases.get(selected));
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
