plugins { id("com.android.application") }

android {
    namespace = "local.lightcraft.frames"
    compileSdk = 36
    defaultConfig {
        applicationId = "local.lightcraft.frames"
        minSdk = 29
        targetSdk = 36
        versionCode = 7
        versionName = "1.4.2"
    }
    buildTypes {
        release {
            // Signed with this Mac's debug key: fine for testing by file, not for the Play Store.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // The page is shared with the Mac app.
    sourceSets["main"].assets.srcDir("../../web")
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.exifinterface:exifinterface:1.4.1")
}
