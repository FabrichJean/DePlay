package site.fabrich.ondeplay.ui.components

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import okhttp3.MediaType
import okhttp3.RequestBody
import okio.BufferedSink
import okio.source
import site.fabrich.ondeplay.ui.theme.C
import site.fabrich.ondeplay.ui.theme.Mono
import site.fabrich.ondeplay.ui.theme.Shapes
import site.fabrich.ondeplay.ui.theme.T

// ---------- Champs et réglages ----------

/** Champ de saisie : libellé au-dessus, filet qui prend la couleur de l'état (focus, erreur) */
@Composable
fun Field(
    value: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    label: String? = null,
    placeholder: String = "",
    hint: String? = null,
    error: String? = null,
    mono: Boolean = false,
    secret: Boolean = false,
    singleLine: Boolean = true,
    minLines: Int = 1,
    enabled: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    var focused by remember { mutableStateOf(false) }
    val line by animateColorAsState(if (error != null) C.danger else if (focused) C.primary else C.borderStrong, label = "field")
    Column(modifier) {
        if (label != null) Text(label, style = T.smallMedium, color = C.muted, modifier = Modifier.padding(bottom = 6.dp, start = 2.dp))
        BasicTextField(
            value = value, onValueChange = onChange, enabled = enabled, singleLine = singleLine, minLines = minLines,
            textStyle = (if (mono) T.mono else T.body).copy(color = if (enabled) C.text else C.muted, fontFamily = if (mono) Mono else T.body.fontFamily),
            cursorBrush = SolidColor(C.primary),
            visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = if (secret) KeyboardType.Password else keyboardType, autoCorrectEnabled = false, capitalization = KeyboardCapitalization.None),
            modifier = Modifier.fillMaxWidth().onFocusChanged { focused = it.isFocused },
            decorationBox = { inner ->
                Row(
                    Modifier.fillMaxWidth().then(if (singleLine) Modifier.height(50.dp) else Modifier)
                        .clip(Shapes.tile).background(C.bg, Shapes.tile).border(1.dp, line, Shapes.tile).padding(start = 14.dp, end = if (trailing != null) 6.dp else 14.dp, top = if (singleLine) 0.dp else 12.dp, bottom = if (singleLine) 0.dp else 12.dp),
                    verticalAlignment = if (singleLine) Alignment.CenterVertically else Alignment.Top,
                ) {
                    Box(Modifier.weight(1f)) {
                        if (value.isEmpty()) Text(placeholder, style = if (mono) T.mono else T.body, color = C.subtle)
                        inner()
                    }
                    trailing?.invoke(this)
                }
            },
        )
        val note = error ?: hint
        if (note != null) Text(note, style = T.small, color = if (error != null) C.danger else C.subtle, modifier = Modifier.padding(top = 6.dp, start = 2.dp))
    }
}

@Composable
fun ToggleRow(title: String, subtitle: String?, checked: Boolean, onChange: (Boolean) -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val tick = rememberTick()
    Row(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = T.bodyMedium, color = if (enabled) C.text else C.muted)
            if (subtitle != null) Text(subtitle, style = T.small, color = C.muted, modifier = Modifier.padding(top = 2.dp))
        }
        Spacer(Modifier.width(12.dp))
        Switch(
            checked = checked, enabled = enabled, onCheckedChange = { tick(); onChange(it) },
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White, checkedTrackColor = C.primary, checkedBorderColor = C.primary,
                uncheckedThumbColor = C.muted, uncheckedTrackColor = C.surfaceHi, uncheckedBorderColor = C.borderStrong,
            ),
        )
    }
}

/** Ligne de liste : pastille d'icône, titre, sous-titre, élément de fin (chevron par défaut quand elle est cliquable) */
@Composable
fun ListRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    icon: ImageVector? = null,
    tint: Color = C.primary,
    onClick: (() -> Unit)? = null,
    mono: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier.fillMaxWidth().then(if (onClick != null) Modifier.pressable(onClick = onClick) else Modifier).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) { IconTile(icon, tint, size = 38.dp); Spacer(Modifier.width(14.dp)) }
        Column(Modifier.weight(1f)) {
            Text(title, style = if (mono) T.monoMedium else T.bodyMedium, color = C.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle != null) Text(subtitle, style = if (mono) T.monoSmall else T.small, color = C.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (trailing != null) { Spacer(Modifier.width(8.dp)); trailing() }
        else if (onClick != null) Icon(Icons.Rounded.ChevronRight, null, Modifier.size(20.dp), tint = C.subtle)
    }
}

@Composable
fun Chips(options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    LazyRow(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(options.size) { i ->
            val (key, label) = options[i]
            FilterChip(label, selected == key, { onSelect(key) })
        }
    }
}

enum class BannerKind { Info, Success, Warning, Danger }

@Composable
fun Banner(text: String, kind: BannerKind = BannerKind.Info, modifier: Modifier = Modifier, title: String? = null) {
    val (color, icon) = when (kind) {
        BannerKind.Info -> C.primary to Icons.Rounded.Info
        BannerKind.Success -> C.ok to Icons.Rounded.CheckCircleOutline
        BannerKind.Warning -> C.warn to Icons.Rounded.WarningAmber
        BannerKind.Danger -> C.danger to Icons.Rounded.ErrorOutline
    }
    Row(
        modifier.fillMaxWidth().clip(Shapes.tile).background(color.copy(alpha = 0.08f), Shapes.tile).border(BorderStroke(1.dp, color.copy(alpha = 0.28f)), Shapes.tile).padding(14.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(icon, null, Modifier.size(20.dp), tint = color)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            if (title != null) Text(title, style = T.bodySemi, color = C.text)
            Text(text, style = T.small.copy(lineHeight = 19.sp), color = C.muted)
        }
    }
}

@Composable
fun Tag(text: String, color: Color = C.muted, mono: Boolean = false) {
    Text(
        text, style = if (mono) T.monoSmall else T.label, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis,
        modifier = Modifier.clip(Shapes.pill).background(color.copy(alpha = 0.1f)).border(1.dp, color.copy(alpha = 0.25f), Shapes.pill).padding(horizontal = 10.dp, vertical = 3.dp),
    )
}

// ---------- Feuilles ----------

/** Ce que la feuille demande avant d'agir : un motif (obligatoire ou non), ou de retaper un nom pour confirmer */
data class Ask(val label: String, val placeholder: String = "", val mustEqual: String? = null, val required: Boolean = false, val multiline: Boolean = false)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ActionSheet(
    title: String,
    message: String?,
    confirmLabel: String,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
    danger: Boolean = false,
    ask: Ask? = null,
    icon: ImageVector? = null,
    busy: Boolean = false,
) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    var typed by rememberSaveable { mutableStateOf("") }
    val ready = when {
        ask == null -> true
        ask.mustEqual != null -> typed == ask.mustEqual
        ask.required -> typed.isNotBlank()
        else -> true
    }
    ModalBottomSheet(
        onDismissRequest = onDismiss, sheetState = sheet, containerColor = C.surface, contentColor = C.text,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    ) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp).imePadding().navigationBarsPadding()) {
            Text(title, style = T.title.copy(fontSize = 22.sp), color = C.text)
            if (message != null) { Spacer(Modifier.height(8.dp)); Text(message, style = T.body, color = C.muted) }
            if (ask != null) {
                Spacer(Modifier.height(16.dp))
                Field(typed, { typed = it }, label = ask.label, placeholder = ask.placeholder, mono = ask.mustEqual != null, singleLine = !ask.multiline, minLines = if (ask.multiline) 3 else 1)
            }
            Spacer(Modifier.height(22.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SecondaryButton("Cancel", { scope.launch { sheet.hide(); onDismiss() } }, Modifier.weight(1f))
                if (danger) {
                    Row(
                        Modifier.weight(1.4f).height(50.dp).clip(Shapes.tile).background(if (ready) C.danger else C.danger.copy(alpha = 0.35f), Shapes.tile)
                            .pressable(enabled = ready && !busy, haptic = true) { onConfirm(typed.trim()) },
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
                    ) {
                        if (icon != null) { Icon(icon, null, Modifier.size(18.dp), tint = Color.White); Spacer(Modifier.width(8.dp)) }
                        Text(confirmLabel, style = T.bodySemi, color = Color.White)
                    }
                } else {
                    PrimaryButton(confirmLabel, { onConfirm(typed.trim()) }, Modifier.weight(1.4f), icon = icon, loading = busy, enabled = ready)
                }
            }
        }
    }
}

/** Feuille libre (contenu au choix) */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(onDismiss: () -> Unit, content: @Composable () -> Unit) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss, sheetState = sheet, containerColor = C.surface, contentColor = C.text,
        shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
    ) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp).imePadding().navigationBarsPadding()) { content() }
    }
}

// ---------- Fichiers choisis sur le téléphone ----------

/** Corps de requête lu en flux depuis un fichier choisi (jamais chargé en mémoire) */
class UriBody(private val resolver: ContentResolver, private val uri: Uri, private val type: MediaType?, private val size: Long) : RequestBody() {
    override fun contentType() = type
    override fun contentLength() = size
    override fun writeTo(sink: BufferedSink) {
        resolver.openInputStream(uri)?.use { sink.writeAll(it.source()) } ?: throw java.io.IOException("Can't read this file.")
    }
}

data class Picked(val uri: Uri, val name: String, val size: Long)

fun Context.describe(uri: Uri): Picked {
    var name = uri.lastPathSegment ?: "file"
    var size = -1L
    contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
        if (c.moveToFirst()) {
            c.getString(0)?.let { name = it }
            if (!c.isNull(1)) size = c.getLong(1)
        }
    }
    return Picked(uri, name, size)
}
