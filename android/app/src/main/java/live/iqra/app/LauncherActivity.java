package live.iqra.app;

import android.net.Uri;

/**
 * Opens iqra.live in the Trusted Web Activity. Every page it opens, from the
 * launcher icon or from an iqra.live link, gets ?app=android, which tells the
 * site it is inside the app (artifacts/iqra-assistant/src/lib/android-app.ts):
 * there, packs are bought through Google Play, as Google Play requires.
 */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    @Override
    protected Uri getLaunchingUrl() {
        Uri uri = super.getLaunchingUrl();
        if (uri == null || uri.getQueryParameter("app") != null) return uri;
        return uri.buildUpon().appendQueryParameter("app", "android").build();
    }
}
