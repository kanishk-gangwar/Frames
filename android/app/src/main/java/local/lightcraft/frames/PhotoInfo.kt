package local.lightcraft.frames

import android.content.ContentResolver
import android.net.Uri
import android.provider.OpenableColumns
import androidx.exifinterface.media.ExifInterface
import org.json.JSONObject
import java.io.File
import java.util.Locale
import kotlin.math.roundToInt

object PhotoInfo {
    private val brands = linkedMapOf(
        "sony" to "SONY", "leica" to "Leica", "nikon" to "Nikon", "canon" to "Canon", "fuji" to "FUJIFILM", "hasselblad" to "Hasselblad",
        "panasonic" to "Panasonic", "dji" to "DJI", "apple" to "Apple", "google" to "Google", "samsung" to "Samsung", "xiaomi" to "Xiaomi",
        "oneplus" to "OnePlus", "olympus" to "Olympus", "om digital" to "OM System", "ricoh" to "RICOH", "motorola" to "Motorola",
        "oppo" to "OPPO", "vivo" to "vivo", "realme" to "realme", "nothing" to "Nothing", "huawei" to "Huawei", "honor" to "HONOR",
    )
    private val romans = mapOf("M2" to " II", "M3" to " III", "M4" to " IV", "M5" to " V")

    private fun brand(make: String) = brands.entries.firstOrNull { make.contains(it.key, ignoreCase = true) }?.value ?: make

    private fun model(raw: String, brand: String): String {
        if (raw.startsWith("ILCE-", ignoreCase = true)) {
            val code = raw.drop(5)
            val mark = romans.entries.firstOrNull { code.endsWith(it.key) } ?: return "α$code"
            return "α" + code.removeSuffix(mark.key) + mark.value
        }
        return if (brand.isNotEmpty() && raw.startsWith("$brand ", ignoreCase = true)) raw.drop(brand.length + 1) else raw
    }

    private fun number(v: Double) = if (v % 1.0 == 0.0) v.toInt().toString() else String.format(Locale.US, "%.1f", v)

    fun read(resolver: ContentResolver, uri: Uri): JSONObject {
        val exif = resolver.openInputStream(uri)?.use { ExifInterface(it) } ?: throw IllegalStateException("That photo could not be opened")
        fun text(tag: String) = exif.getAttribute(tag)?.trim { it <= ' ' }.orEmpty()
        val make = brand(text(ExifInterface.TAG_MAKE))
        val info = JSONObject()
            .put("brand", make)
            .put("model", model(text(ExifInterface.TAG_MODEL), make))
            .put("lens", text(ExifInterface.TAG_LENS_MODEL).takeUnless { it.startsWith("---") }.orEmpty())
            .put("iso", text(ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY).takeUnless { it == "0" }.orEmpty())
            .put("author", text(ExifInterface.TAG_ARTIST))
            .put("caption", text(ExifInterface.TAG_IMAGE_DESCRIPTION))
        exif.getAttributeDouble(ExifInterface.TAG_FOCAL_LENGTH, 0.0).takeIf { it > 0 }?.let { info.put("focal", number(it) + "mm") }
        exif.getAttributeDouble(ExifInterface.TAG_F_NUMBER, 0.0).takeIf { it > 0 }?.let { info.put("aperture", "f/" + number(it)) }
        exif.getAttributeDouble(ExifInterface.TAG_EXPOSURE_TIME, 0.0).takeIf { it > 0 }?.let {
            info.put("shutter", if (it < 0.3) "1/${(1 / it).roundToInt()}s" else number(it) + "s")
        }
        Regex("""^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d)""").find(text(ExifInterface.TAG_DATETIME_ORIGINAL))?.destructured?.let { (y, m, d, time) ->
            if (y != "0000") info.put("date", "$y-$m-$d").put("time", time)
        }
        return JSONObject().put("path", uri.toString()).put("name", name(resolver, uri)).put("info", info)
    }

    private fun name(resolver: ContentResolver, uri: Uri): String =
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
            ?.substringBeforeLast('.')?.ifBlank { null } ?: "photo"

    fun write(file: File, info: JSONObject) {
        val exif = ExifInterface(file)
        fun set(tag: String, value: String?) { value?.takeIf { it.isNotBlank() }?.let { exif.setAttribute(tag, it) } }
        fun value(key: String): Double? {
            val parts = info.optString(key).removePrefix("f/").trim { it.isLetter() || it == ' ' }.split("/").map { it.toDoubleOrNull() ?: return null }
            return if (parts.size == 2 && parts[1] != 0.0) parts[0] / parts[1] else parts.singleOrNull()
        }
        set(ExifInterface.TAG_MAKE, info.optString("brand"))
        // EXIF text is ASCII, so the α goes back to the camera's own code.
        set(ExifInterface.TAG_MODEL, romans.entries.fold(info.optString("model")) { m, (code, roman) -> if (m.startsWith("α") && m.endsWith(roman)) m.removeSuffix(roman) + code else m }.replace("α", "ILCE-"))
        set(ExifInterface.TAG_LENS_MODEL, info.optString("lens"))
        set(ExifInterface.TAG_ARTIST, info.optString("author"))
        value("focal")?.let { set(ExifInterface.TAG_FOCAL_LENGTH, "${(it * 100).roundToInt()}/100") }
        value("aperture")?.let { set(ExifInterface.TAG_F_NUMBER, it.toString()) }
        value("shutter")?.let { set(ExifInterface.TAG_EXPOSURE_TIME, it.toString()) }
        value("iso")?.let { set(ExifInterface.TAG_PHOTOGRAPHIC_SENSITIVITY, it.roundToInt().toString()) }
        info.optString("date").takeIf { it.length == 10 }?.let { set(ExifInterface.TAG_DATETIME_ORIGINAL, "${it.replace('-', ':')} ${info.optString("time").ifBlank { "00:00" }}:00") }
        exif.saveAttributes()
    }
}
