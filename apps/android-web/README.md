# TradeVelocity for Android

This app opens the hosted TradeVelocity workspace in an Android window. It uses the same accounts, simulated order book, and portfolio as the website and requires an internet connection.

Build with JDK 21, Gradle 9.6 or compatible, and Android SDK 36. Open this directory in Android Studio or run `gradle assembleDebug` from the directory for development. For `gradle assembleRelease`, supply the existing signing key through `TRADEVELOCITY_ANDROID_KEYSTORE`, `TRADEVELOCITY_ANDROID_STORE_PASSWORD`, `TRADEVELOCITY_ANDROID_KEY_ALIAS`, and `TRADEVELOCITY_ANDROID_KEY_PASSWORD`. The key stays outside the repository.

The application ID is `com.tradevelocity.nativeapp`. An update over an existing installation requires the original signing key. Local sign-in settings may reset when moving from the previous app.
