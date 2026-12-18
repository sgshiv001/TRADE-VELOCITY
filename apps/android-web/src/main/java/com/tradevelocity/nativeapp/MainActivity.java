package com.tradevelocity.nativeapp;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Scanner;

public final class MainActivity extends Activity {
    private static final String HOST = "gettradevelocity.onrender.com";
    private static final String ORIGIN = "https://" + HOST;
    private static final String HOME = ORIGIN + "/app?view=trade";
    private static final long LOAD_TIMEOUT_MS = 50_000L;
    private final Runnable loadTimeout = this::showRetry;
    private FrameLayout root;
    private WebView workspace;
    private WorkspaceNavigation navigation;
    private LaunchPanel panel;
    private ProgressBar pageProgress;
    private String retryUrl = HOME;
    private String route = "";
    private boolean dark;
    private boolean loading;
    private boolean failed;
    private boolean firstLoad = true;
    private boolean signedIn;
    private boolean modal;
    private boolean keyboard;
    private String fallbackShellScript;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        configureWindow();

        root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                int safeTypes = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime();
                android.graphics.Insets safe = insets.getInsets(safeTypes);
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                keyboard = insets.isVisible(WindowInsets.Type.ime());
                updateNavigation();
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            keyboard = insets.getSystemWindowInsetBottom() > insets.getStableInsetBottom() + dp(40);
            updateNavigation();
            return insets.consumeSystemWindowInsets();
        });

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        root.addView(column, new FrameLayout.LayoutParams(-1, -1));

        workspace = createWorkspace();
        column.addView(workspace, new LinearLayout.LayoutParams(-1, 0, 1f));
        navigation = new WorkspaceNavigation(this, this::openTab);
        navigation.setVisibility(View.GONE);
        column.addView(navigation, new LinearLayout.LayoutParams(-1, -2));

        pageProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        pageProgress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        pageProgress.setVisibility(View.GONE);
        root.addView(pageProgress, new FrameLayout.LayoutParams(-1, dp(2), Gravity.TOP));

        panel = new LaunchPanel(this, dark, () -> workspace.loadUrl(retryUrl));
        root.addView(panel, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        applyTheme();
        configureWebClients();
        installShellEvents();

        beginLoad();
        if (state == null || workspace.restoreState(state) == null) workspace.loadUrl(HOME);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::goBack);
        }
    }

    private void configureWindow() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
    }

    private WebView createWorkspace() {
        WebView web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        return web;
    }

    private void configureWebClients() {
        workspace.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                pageProgress.setProgress(value);
                pageProgress.setVisibility(!failed && !firstLoad && value < 100 ? View.VISIBLE : View.GONE);
            }
        });
        workspace.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (isWorkspace(url)) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException ignored) {
                        // Stay in TradeVelocity when the device has no external browser.
                    }
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap icon) {
                if (!isWorkspace(Uri.parse(url))) {
                    view.stopLoading();
                    showRetry();
                    return;
                }
                retryUrl = url;
                if (!loading || failed) beginLoad();
                signedIn = false;
                modal = false;
                updateNavigation();
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                if (isWorkspace(Uri.parse(url))) finishLoad();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (isWorkspace(Uri.parse(url)) && fallbackShellScript != null) {
                    view.evaluateJavascript(fallbackShellScript, null);
                }
                if (isWorkspace(Uri.parse(url))) {
                    view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                        @Override
                        public void onComplete(long requestId) {
                            if (url.equals(view.getUrl())) finishLoad();
                        }
                    });
                }
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                if (isWorkspace(Uri.parse(url))) retryUrl = url;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showRetry();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 500) showRetry();
            }
        });
    }

    private void installShellEvents() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(workspace, "TradeVelocityShell", Collections.singleton(ORIGIN),
                (view, message, sourceOrigin, mainFrame, reply) -> {
                    if (!mainFrame || !isWorkspace(sourceOrigin)) return;
                    String info = message.getData();
                    if (info == null || info.length() > 300) return;
                    try {
                        JSONObject screen = new JSONObject(info);
                        route = screen.optString("view");
                        signedIn = screen.optBoolean("workspace");
                        modal = screen.optBoolean("modal");
                        String theme = screen.optString("theme");
                        if (!theme.isEmpty() && dark != "dark".equals(theme)) {
                            dark = "dark".equals(theme);
                            applyTheme();
                        }
                        updateNavigation();
                    } catch (JSONException ignored) {
                        // Only presentation state is read from the page.
                    }
                });

        String script;
        // Reading a packaged resource avoids any dependency on scripts from a secondary origin.
        try (InputStream resource = getResources().openRawResource(R.raw.workspace_shell);
             Scanner scanner = new Scanner(resource, StandardCharsets.UTF_8.name()).useDelimiter("\\A")) {
            script = scanner.hasNext() ? scanner.next() : "";
        } catch (IOException error) {
            throw new IllegalStateException("Missing Android workspace integration", error);
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(workspace, script, Collections.singleton(ORIGIN));
        } else {
            fallbackShellScript = script;
        }
    }

    private void openTab(String next) {
        String script = "Boolean(window.tradeVelocityAndroid && window.tradeVelocityAndroid.navigate("
                + JSONObject.quote(next) + "))";
        workspace.evaluateJavascript(script, handled -> {
            if (!"true".equals(handled)) {
                workspace.loadUrl(ORIGIN + "/app?view=" + next);
            }
        });
    }

    private void applyTheme() {
        int background = dark ? 0xff101112 : 0xfff3f5f6;
        root.setBackgroundColor(background);
        workspace.setBackgroundColor(background);
        pageProgress.setProgressTintList(android.content.res.ColorStateList.valueOf(dark ? 0xff90e3bb : 0xff116647));
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(dark ? 0 : mask, mask);
            }
        } else {
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            if (!dark) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
    }

    private void updateNavigation() {
        navigation.showRoute(route, dark);
        navigation.setVisibility(signedIn && !failed && !keyboard && !modal && !firstLoad ? View.VISIBLE : View.GONE);
    }

    private void beginLoad() {
        if (loading && !failed) return;
        boolean wasFailed = failed;
        failed = false;
        loading = true;
        workspace.setVisibility(View.VISIBLE);
        if (firstLoad || wasFailed) {
            panel.showLoading(firstLoad && !wasFailed);
            workspace.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        }
        root.removeCallbacks(loadTimeout);
        root.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
    }

    private void finishLoad() {
        if (!loading || failed) return;
        root.removeCallbacks(loadTimeout);
        loading = false;
        firstLoad = false;
        workspace.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        panel.dismiss();
        updateNavigation();
    }

    private void showRetry() {
        root.removeCallbacks(loadTimeout);
        loading = false;
        failed = true;
        pageProgress.setVisibility(View.GONE);
        workspace.setVisibility(View.INVISIBLE);
        workspace.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        panel.showFailure();
        updateNavigation();
    }

    private static boolean isWorkspace(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost())
                && (url.getPort() == -1 || url.getPort() == 443);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void goBack() {
        if (workspace.canGoBack()) workspace.goBack();
        else finish();
    }

    @Override
    public void onBackPressed() {
        goBack();
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        workspace.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override
    protected void onDestroy() {
        root.removeCallbacks(loadTimeout);
        ((LinearLayout) workspace.getParent()).removeView(workspace);
        workspace.destroy();
        super.onDestroy();
    }
}
