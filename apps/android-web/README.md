# TradeVelocity for Android

The Android app uses the same live accounts, paper order book and portfolio as TradeVelocity on the web. The native tab bar gives signed-in traders quick access to Markets, Trade, Orders, Portfolio and Profile. The app follows the workspace’s light or dark appearance and honours Android’s animation settings during launch.

Open this directory in Android Studio or build with JDK 21, Gradle 9.6 and Android SDK 36.

- Run `gradle assembleDebug` for a development build.
- Run `gradle assembleRelease` with `TRADEVELOCITY_ANDROID_KEYSTORE`, `TRADEVELOCITY_ANDROID_STORE_PASSWORD`, `TRADEVELOCITY_ANDROID_KEY_ALIAS` and `TRADEVELOCITY_ANDROID_KEY_PASSWORD` set in the build environment.
- Verify the signing certificate with `apksigner verify --print-certs` before distributing an update.

The application ID is `com.tradevelocity.nativeapp`. The APK requires Android 7.0 or later and an internet connection. An in-place update requires the certificate used by the installed APK. The earlier GitHub prototype used the prototype signing certificate.

[Groww](https://groww.in/) is a future design reference for market discovery, holdings summaries and fast access to order entry.
