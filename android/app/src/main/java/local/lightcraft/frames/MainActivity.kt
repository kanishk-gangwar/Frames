package local.lightcraft.frames

import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Log
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max

private const val ORIGIN = "https://frames.local"
private const val TAG = "Frames"

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private val io = Executors.newSingleThreadExecutor()
    private var ready = false
    private val pending = mutableListOf<Uri>()
    private var pickCall = 0
    private var logoCall = 0

    private val photoPicker = registerForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(30)) { uris ->
        answer(pickCall) { describe(uris) }
    }
    private val logoPicker = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        answer(logoCall) { uri?.let { "data:image/png;base64," + Base64.encodeToString(encode(decode(it, 800), Bitmap.CompressFormat.PNG), Base64.NO_WRAP) } ?: JSONObject.NULL }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.textZoom = 100
            setBackgroundColor(getColor(R.color.panel))
            webChromeClient = WebChromeClient()
            webViewClient = Pages()
            addJavascriptInterface(Bridge(), "AndroidHost")
        }
        val root = FrameLayout(this).apply { addView(web) }
        setContentView(root)
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { v, insets ->
                val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(i.left, i.top, i.right, i.bottom)
                WindowInsets.CONSUMED
            }
        }
        onBackPressedDispatcher.addCallback(this) {
            web.evaluateJavascript("window.goBack ? goBack() : false") {
                when (it) {
                    "true" -> Unit
                    "\"busy\"" -> moveTaskToBack(true)
                    else -> finish()
                }
            }
        }
        if (savedInstanceState == null) receive(intent)
        web.loadUrl("$ORIGIN/index.html")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (ready) web.evaluateJavascript("startFresh()", null)
        receive(intent)
    }

    override fun onDestroy() {
        io.shutdown()
        web.destroy()
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    private fun receive(intent: Intent) {
        pending += when (intent.action) {
            Intent.ACTION_SEND -> listOfNotNull(intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
            Intent.ACTION_SEND_MULTIPLE -> intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
            else -> emptyList()
        }
        flush()
    }

    private fun flush() {
        if (!ready || pending.isEmpty()) return
        val uris = pending.toList()
        pending.clear()
        io.execute {
            val photos = describe(uris)
            runOnUiThread { web.evaluateJavascript("addPhotos($photos)", null) }
        }
    }

    private fun describe(uris: List<Uri>) = JSONArray().apply {
        uris.forEach { uri -> runCatching { PhotoInfo.read(contentResolver, uri) }.onSuccess(::put).onFailure { Log.e(TAG, "Unreadable photo", it) } }
    }

    private fun answer(id: Int, work: () -> Any) = io.execute {
        val result = try {
            true to work()
        } catch (e: Exception) {
            Log.e(TAG, "Call failed", e)
            false to (e.message ?: "Something went wrong")
        } catch (e: OutOfMemoryError) {
            Log.e(TAG, "Out of memory", e)
            false to "This photo is too large for this phone"
        }
        val value = JSONArray().put(result.second).toString().let { it.substring(1, it.length - 1) }
        runOnUiThread { if (!isDestroyed) web.evaluateJavascript("hostReply($id, ${result.first}, $value)", null) }
    }

    private fun decode(uri: Uri, limit: Int): Bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(contentResolver, uri)) { decoder, info, _ ->
        val long = max(info.size.width, info.size.height)
        if (long > limit) decoder.setTargetSize(max(1, info.size.width * limit / long), max(1, info.size.height * limit / long))
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
    }

    private fun encode(bitmap: Bitmap, format: Bitmap.CompressFormat, quality: Int = 100): ByteArray =
        ByteArrayOutputStream().also { bitmap.compress(format, quality, it); bitmap.recycle() }.toByteArray()

    private fun part(id: Int) = File(cacheDir, "export-$id.jpg")

    private fun save(id: Int, name: String, info: JSONObject): String {
        val file = part(id)
        try {
            PhotoInfo.write(file, info)
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/LightCraft Frames")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values) ?: error("Pictures folder is not available")
            try {
                (contentResolver.openOutputStream(uri) ?: error("Could not save the frame")).use { out -> file.inputStream().use { it.copyTo(out) } }
                contentResolver.update(uri, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) {
                contentResolver.delete(uri, null, null)
                throw e
            }
            return uri.toString()
        } finally {
            file.delete()
        }
    }

    private inner class Bridge {
        @JavascriptInterface
        fun chunk(id: Int, data: String) = part(id).appendBytes(Base64.decode(data, Base64.DEFAULT))

        @JavascriptInterface
        fun call(id: Int, json: String) {
            val request = JSONObject(json)
            val images = PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
            val state = File(filesDir, "state.json")
            when (val op = request.getString("op")) {
                "open" -> runOnUiThread { pickCall = id; photoPicker.launch(images) }
                "logo" -> runOnUiThread { logoCall = id; logoPicker.launch(images) }
                "load" -> answer(id) { if (state.exists()) state.readText() else "{}" }
                "store" -> answer(id) { state.writeText(request.getString("json")); true }
                "ready" -> runOnUiThread { ready = true; flush(); answer(id) { true } }
                "saveTo" -> answer(id) { request.getString("name") }
                "folder" -> answer(id) { "Pictures" }
                "write" -> answer(id) { save(id, request.getString("path").substringAfterLast('/'), request.getJSONObject("info")) }
                "reveal" -> runOnUiThread {
                    val paths = request.getJSONArray("paths")
                    val uris = ArrayList(List(paths.length()) { Uri.parse(paths.getString(it)) })
                    val send = if (uris.size == 1) Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0]) else Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                    send.setType("image/jpeg").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    startActivity(Intent.createChooser(send, null))
                    answer(id) { true }
                }
                else -> answer(id) { error("Unknown call $op") }
            }
        }
    }

    private inner class Pages : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !request.url.toString().startsWith(ORIGIN)

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
            val url = request.url
            return try {
                if (!url.toString().startsWith("$ORIGIN/")) return missing()
                if (url.path == "/img") {
                    val size = url.getQueryParameter("max")?.toIntOrNull() ?: 0
                    val uri = Uri.parse(url.getQueryParameter("p"))
                    // At full size a JPEG goes through untouched; other formats are decoded first.
                    if (size == 0 && contentResolver.getType(uri) == "image/jpeg") WebResourceResponse("image/jpeg", null, contentResolver.openInputStream(uri))
                    else WebResourceResponse("image/jpeg", null, ByteArrayInputStream(encode(decode(uri, if (size > 0) size else 12000), Bitmap.CompressFormat.JPEG, if (size in 1..1600) 90 else 98)))
                } else {
                    val path = url.path.orEmpty().removePrefix("/")
                    val mime = when (path.substringAfterLast('.')) { "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"; "ttf" -> "font/ttf"; "otf" -> "font/otf"; "woff2" -> "font/woff2"; else -> "application/octet-stream" }
                    WebResourceResponse(mime, "utf-8", assets.open(path))
                }
            } catch (e: Exception) {
                Log.e(TAG, "Could not serve ${url.path}", e)
                missing()
            } catch (e: OutOfMemoryError) {
                Log.e(TAG, "Out of memory serving ${url.path}", e)
                missing()
            }
        }

        private fun missing() = WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    }
}
