import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("com.google.gms.google-services")
}

// La URL, la clave pública y el nombre del bot salen del .env de la PWA; con -PsupabaseUrl y -PsupabaseAnonKey se usa otro Supabase
val webEnv = Properties().apply {
    val file = rootDir.resolve("../ListaTareas/.env")
    if (file.exists()) file.reader().use { load(it) }
}

fun setting(property: String, env: String): String =
    (findProperty(property) as String? ?: webEnv.getProperty(env) ?: System.getenv(env)).orEmpty().trim().trim('"', '\'')
        .ifEmpty { error("Falta $env en ListaTareas/.env (o pasa -P$property=…)") }

// La firma vive fuera del repositorio: local.properties dice dónde (signing.properties=…). Sin ella, el APK sale sin firmar
val signing = Properties().apply {
    val local = Properties().apply { rootDir.resolve("local.properties").takeIf { it.exists() }?.reader()?.use { load(it) } }
    local.getProperty("signing.properties")?.let { file(it).reader().use { reader -> load(reader) } }
}

android {
    namespace = "app.apunta"
    compileSdk = 36

    defaultConfig {
        // Android exige al menos un punto. Tras publicar la app ya no se puede cambiar
        applicationId = "apunta.apunta"
        minSdk = 26
        targetSdk = 36
        versionCode = 2
        versionName = "1.1.0"

        val webHost = "proyecto-personal1.vercel.app"
        manifestPlaceholders["webHost"] = webHost
        buildConfigField("String", "WEB_URL", "\"${findProperty("webUrl") ?: "https://$webHost"}\"")
        buildConfigField("String", "SUPABASE_URL", "\"${setting("supabaseUrl", "VITE_SUPABASE_URL")}\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"${setting("supabaseAnonKey", "VITE_SUPABASE_ANON_KEY")}\"")
        buildConfigField("String", "TELEGRAM_BOT", "\"${setting("telegramBot", "VITE_TELEGRAM_BOT_USERNAME")}\"")
    }

    if (!signing.isEmpty) signingConfigs.create("release") {
        storeFile = file(signing.getProperty("storeFile"))
        storePassword = signing.getProperty("password")
        keyAlias = signing.getProperty("alias")
        keyPassword = signing.getProperty("password")
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.03.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.12.0")
    implementation("androidx.glance:glance-appwidget:1.2.0")
    implementation("androidx.work:work-runtime:2.11.2")

    implementation(platform("io.github.jan-tennert.supabase:bom:3.5.0"))
    implementation("io.github.jan-tennert.supabase:auth-kt")
    implementation("io.github.jan-tennert.supabase:postgrest-kt")
    implementation("io.github.jan-tennert.supabase:functions-kt")
    implementation("io.github.jan-tennert.supabase:storage-kt")
    implementation("io.ktor:ktor-client-okhttp:3.4.1")

    implementation("com.google.firebase:firebase-messaging:26.0.3")

    // Android no saca texto de un PDF hasta la versión 15
    implementation("com.tom-roush:pdfbox-android:2.0.27.0")

    testImplementation("junit:junit:4.13.2")
}
