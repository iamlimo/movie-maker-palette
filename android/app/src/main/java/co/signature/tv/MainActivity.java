package co.signature.tv;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import android.content.pm.ActivityInfo;
import co.signature.tv.exoplayer.ExoPlayerPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        registerPlugin(ExoPlayerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
