package app.apunta.data

import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import java.io.File

/** Archivos pequeños de la app. Se escriben enteros y se cambian de golpe, para no dejar uno a medias. */
class LocalStore(private val dir: File) {
    fun read(key: String): String? = runCatching { File(dir, key).takeIf(File::exists)?.readText() }.getOrNull()

    fun write(key: String, value: String) {
        dir.mkdirs()
        val temp = File(dir, "$key.tmp")
        temp.writeText(value)
        // En Android renameTo sustituye al anterior; en Windows (pruebas) no
        if (!temp.renameTo(File(dir, key))) {
            temp.copyTo(File(dir, key), overwrite = true)
            temp.delete()
        }
    }

    /** La última copia de algo del servidor; vacía si no hay o es de un formato anterior. */
    fun <T> readList(key: String, item: KSerializer<T>): List<T> =
        read(key)?.let { runCatching { AppJson.decodeFromString(ListSerializer(item), it) }.getOrNull() }.orEmpty()

    /** Sin espacio en el teléfono solo se pierde la copia: los datos siguen en el servidor. */
    fun <T> writeList(key: String, item: KSerializer<T>, list: List<T>) =
        runCatching { write(key, AppJson.encodeToString(ListSerializer(item), list)) }

    fun delete(key: String) {
        File(dir, key).delete()
    }

    /** Todo lo guardado de una cuenta, también lo pendiente de subir. */
    fun deleteAccount(id: String) {
        dir.listFiles { file -> id in file.name }?.forEach { it.delete() }
    }
}
