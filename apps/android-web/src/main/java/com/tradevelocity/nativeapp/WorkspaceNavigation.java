package com.tradevelocity.nativeapp;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

final class WorkspaceNavigation extends LinearLayout {
    private static final String[] ROUTES = {"markets", "trade", "orders", "portfolio", "profile"};
    private static final String[] LABELS = {"Markets", "Trade", "Orders", "Portfolio", "Profile"};
    private static final int[] ICONS = {
            R.drawable.nav_markets, R.drawable.nav_trade, R.drawable.nav_orders,
            R.drawable.nav_portfolio, R.drawable.nav_profile
    };

    interface Navigator {
        void open(String route);
    }

    private final NavItem[] items = new NavItem[ROUTES.length];
    private final View divider;
    private String route = "";
    private boolean dark;

    WorkspaceNavigation(Context context, Navigator navigator) {
        super(context);
        setOrientation(VERTICAL);
        divider = new View(context);
        addView(divider, new LayoutParams(LayoutParams.MATCH_PARENT, dp(1)));

        LinearLayout row = new LinearLayout(context);
        row.setGravity(Gravity.CENTER);
        row.setPadding(dp(8), dp(3), dp(8), dp(4));
        addView(row, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));

        for (int i = 0; i < ROUTES.length; i++) {
            final String target = ROUTES[i];
            NavItem item = new NavItem(context, LABELS[i], ICONS[i]);
            item.setOnClickListener(view -> navigator.open(target));
            items[i] = item;
            row.addView(item, new LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f));
        }
    }

    void showRoute(String next, boolean darkTheme) {
        String selectedRoute = tabFor(next);
        if (selectedRoute.equals(route) && darkTheme == dark && getBackground() != null) return;
        route = selectedRoute;
        dark = darkTheme;
        setBackgroundColor(dark ? 0xff141617 : 0xfffafbfa);
        divider.setBackgroundColor(dark ? 0xff353a38 : 0xffd6dbd7);
        for (int i = 0; i < items.length; i++) {
            items[i].style(route.equals(ROUTES[i]), dark);
        }
    }

    private static String tabFor(String route) {
        switch (route) {
            case "crypto":
            case "watchlist":
                return "markets";
            case "trades":
                return "orders";
            case "funds":
                return "portfolio";
            case "notifications":
            case "settings":
                return "profile";
            default:
                return route;
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable rounded(int color, int radius) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(radius));
        return background;
    }

    private final class NavItem extends LinearLayout {
        private final FrameLayout pill;
        private final ImageView icon;
        private final TextView label;

        NavItem(Context context, String title, int drawable) {
            super(context);
            setOrientation(VERTICAL);
            setGravity(Gravity.CENTER);
            setPadding(dp(2), dp(4), dp(2), dp(4));
            setMinimumHeight(dp(56));
            setClickable(true);
            setFocusable(true);
            setContentDescription(title);
            setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);

            pill = new FrameLayout(context);
            pill.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            addView(pill, new LayoutParams(dp(42), dp(26)));
            icon = new ImageView(context);
            icon.setImageResource(drawable);
            pill.addView(icon, new FrameLayout.LayoutParams(dp(19), dp(19), Gravity.CENTER));

            label = new TextView(context);
            label.setText(title);
            label.setTextSize(11);
            label.setSingleLine(true);
            label.setEllipsize(TextUtils.TruncateAt.END);
            label.setGravity(Gravity.CENTER);
            label.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            LayoutParams labelParams = new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT);
            labelParams.topMargin = dp(2);
            addView(label, labelParams);
        }

        void style(boolean active, boolean dark) {
            setSelected(active);
            int neutral = dark ? 0xffbcc5c1 : 0xff404b46;
            int accent = dark ? 0xffb5f1d6 : 0xff075a3b;
            int ink = active ? accent : neutral;
            int highlight = dark ? 0xff234034 : 0xffd5efe1;
            setBackground(new RippleDrawable(ColorStateList.valueOf(dark ? 0x36ffffff : 0x17000000),
                    null, rounded(Color.WHITE, 12)));
            pill.setBackground(rounded(active ? highlight : Color.TRANSPARENT, 13));
            icon.setImageTintList(ColorStateList.valueOf(ink));
            label.setTextColor(ink);
            label.setTypeface(null, active ? Typeface.BOLD : Typeface.NORMAL);
        }

        @Override
        public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info) {
            super.onInitializeAccessibilityNodeInfo(info);
            info.setClassName(android.widget.Button.class.getName());
        }
    }
}
