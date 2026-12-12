package in.ramacares.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Tells the website whether push notifications can be switched on in this build.
 * Push needs Firebase, which is only set up when android/app/google-services.json is present
 * (the google-services Gradle plugin then generates the "google_app_id" string). Calling
 * PushNotifications.register() without it crashes the app, so the site asks first (ADR-031).
 */
@CapacitorPlugin(name = "RamaApp")
public class RamaAppPlugin extends Plugin {

    @PluginMethod
    public void pushReady(PluginCall call) {
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject result = new JSObject();
        result.put("ready", id != 0);
        call.resolve(result);
    }
}
