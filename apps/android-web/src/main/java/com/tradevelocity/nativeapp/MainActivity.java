package com.tradevelocity.nativeapp;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private static final String HOST = "gettradevelocity.onrender.com";
    private static final String HOME = "https://" + HOST + "/app?view=trade";
    private static final int BACKGROUND = Color.rgb(16, 16, 18);
    private WebView workspace;
    private ProgressBar progress;
    private LinearLayout recovery;
    private String retryUrl = HOME;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout layout = new FrameLayout(this);
        layout.setBackgroundColor(BACKGROUND);
        layout.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });

        workspace = new WebView(this);
        workspace.setBackgroundColor(BACKGROUND);
        WebSettings settings = workspace.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptThirdPartyCookies(workspace, false);
        layout.addView(workspace, new FrameLayout.LayoutParams(-1, -1));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setContentDescription("Loading TradeVelocity");
        progress.setProgressTintList(ColorStateList.valueOf(Color.rgb(203, 203, 209)));
        layout.addView(progress, new FrameLayout.LayoutParams(-1, dp(4), Gravity.TOP));

        recovery = new LinearLayout(this);
        recovery.setBackgroundColor(BACKGROUND);
        recovery.setGravity(Gravity.CENTER);
        recovery.setOrientation(LinearLayout.VERTICAL);
        recovery.setPadding(dp(24), dp(24), dp(24), dp(24));
        TextView message = new TextView(this);
        message.setText("TradeVelocity could not connect. Check your internet connection and try again.");
        message.setTextColor(Color.WHITE);
        message.setTextSize(17);
        message.setGravity(Gravity.CENTER);
        Button retry = new Button(this);
        retry.setText("Retry");
        retry.setOnClickListener(view -> workspace.loadUrl(retryUrl));
        recovery.addView(message);
        recovery.addView(retry);
        recovery.setVisibility(View.GONE);
        layout.addView(recovery, new FrameLayout.LayoutParams(-1, -1));
        setContentView(layout);

        workspace.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value >= 100 || recovery.isShown() ? View.GONE : View.VISIBLE);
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
                        // The workspace remains open if there is no external browser.
                    }
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                recovery.setVisibility(View.GONE);
                workspace.setVisibility(View.VISIBLE);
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
        if (state == null || workspace.restoreState(state) == null) workspace.loadUrl(HOME);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::goBack);
        }
    }

    private static boolean isWorkspace(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost())
                && (url.getPort() == -1 || url.getPort() == 443);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void showRetry() {
        progress.setVisibility(View.GONE);
        workspace.setVisibility(View.INVISIBLE);
        recovery.setVisibility(View.VISIBLE);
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
}
