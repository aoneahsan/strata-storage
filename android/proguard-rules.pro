# Keep the plugin and storage implementations reached through Capacitor.
-keep class com.stratastorage.** { *; }
-keep class com.strata.storage.** { *; }

# Tink's compile-time annotations are absent from security-crypto's runtime graph.
-dontwarn com.google.errorprone.annotations.CanIgnoreReturnValue
-dontwarn com.google.errorprone.annotations.CheckReturnValue
-dontwarn com.google.errorprone.annotations.Immutable
-dontwarn com.google.errorprone.annotations.RestrictedApi
-dontwarn javax.annotation.Nullable
-dontwarn javax.annotation.concurrent.GuardedBy
