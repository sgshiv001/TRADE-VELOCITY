package com.tradevelocity.nativeapp;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

final class LaunchPanel extends FrameLayout {
    private final LinearLayout content;
    private final TextView title;
    private final TextView status;
    private final ProgressBar progress;
    private final Button retry;
    private final boolean motion = Build.VERSION.SDK_INT < 26 || ValueAnimator.areAnimatorsEnabled();

    LaunchPanel(Context context, boolean dark, Runnable onRetry) {
        super(context);
        int base = dark ? 0xff101112 : 0xfff3f5f6;
        int light = dark ? 0xfff4f7f5 : 0xff182420;
        int secondary = dark ? 0xffb6c4bd : 0xff47554f;
        int accent = dark ? 0xff90e3bb : 0xff116647;

        GradientDrawable background = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{dark ? 0xff252e2b : 0xffe4f0e9, base, base});
        setBackground(background);
        setClickable(true);
        content = new LinearLayout(context);
        content.setGravity(Gravity.CENTER);
        content.setOrientation(LinearLayout.VERTICAL);
        FrameLayout.LayoutParams contentParams = new FrameLayout.LayoutParams(
                LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        contentParams.setMargins(dp(28), 0, dp(28), 0);
        addView(content, contentParams);

        ImageView icon = new ImageView(context);
        icon.setImageResource(R.drawable.tradevelocity_icon);
        icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        content.addView(icon, new LinearLayout.LayoutParams(dp(76), dp(76)));
        title = new TextView(context);
        title.setTextColor(light);
        title.setTextSize(29);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        add(title, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 15);

        status = new TextView(context);
        status.setTextColor(secondary);
        status.setTextSize(15);
        status.setGravity(Gravity.CENTER);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        add(status, LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 8);

        progress = new ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(motion);
        progress.setProgress(45);
        ColorStateList accentTint = ColorStateList.valueOf(accent);
        progress.setIndeterminateTintList(accentTint);
        progress.setProgressTintList(accentTint);
        progress.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        add(progress, dp(112), dp(4), 22);

        retry = new Button(context);
        retry.setText("Retry connection");
        retry.setAllCaps(false);
        retry.setMinimumHeight(dp(48));
        retry.setTextColor(dark ? 0xff12231b : 0xffffffff);
        retry.setBackgroundTintList(accentTint);
        retry.setOnClickListener(view -> onRetry.run());
        add(retry, LinearLayout.LayoutParams.WRAP_CONTENT, dp(54), 16);
    }

    void showLoading(boolean firstLaunch) {
        reset();
        title.setText("TradeVelocity");
        status.setText("Connecting to your trading workspace…");
        progress.setVisibility(View.VISIBLE);
        retry.setVisibility(View.GONE);
        if (firstLaunch && motion) {
            content.setAlpha(0f);
            content.setTranslationY(dp(12));
            content.animate().alpha(1f).translationY(0f).setDuration(260)
                    .setInterpolator(new DecelerateInterpolator()).start();
        }
    }

    void showFailure() {
        reset();
        title.setText("Connection interrupted");
        status.setText("Check your internet connection, then try again.");
        progress.setVisibility(View.GONE);
        retry.setVisibility(View.VISIBLE);
    }

    void dismiss() {
        if (getVisibility() != VISIBLE) return;
        if (!motion) {
            setVisibility(View.GONE);
            return;
        }
        setClickable(false);
        animate().alpha(0f).translationY(-dp(7)).setDuration(190)
                .setInterpolator(new DecelerateInterpolator())
                .withEndAction(() -> setVisibility(View.GONE)).start();
    }

    private void reset() {
        animate().cancel();
        content.animate().cancel();
        setAlpha(1f);
        setTranslationY(0f);
        content.setAlpha(1f);
        content.setTranslationY(0f);
        setClickable(true);
        setVisibility(View.VISIBLE);
    }

    private void add(View child, int width, int height, int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(width, height);
        params.topMargin = dp(top);
        content.addView(child, params);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
