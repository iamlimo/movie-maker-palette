package co.signature.tv;

import android.content.Intent;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ExternalBrowser")
public class ExternalBrowserPlugin extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        Uri uri = url == null ? null : Uri.parse(url);

        if (uri == null
                || !"https".equalsIgnoreCase(uri.getScheme())
                || !"signaturetv.co".equalsIgnoreCase(uri.getHost())) {
            call.reject("Only the Signature TV website can be opened.");
            return;
        }

        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            getActivity().startActivity(intent);
            call.resolve(new JSObject());
        } catch (Exception exception) {
            call.reject("No external browser is available.", exception);
        }
    }
}