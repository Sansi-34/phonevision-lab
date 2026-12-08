package com.phonevisionlab.app

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.view.Surface
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.Locale

/**
 * Continuum (PhoneVision Lab) — 主推流工作台界面。
 *
 * 职责：申请摄像头权限、管理相机/服务器生命周期、预览等比防拉伸、前后摄无缝切换、
 * 手电筒补光热开关、旧手机省电防烧屏黑屏罩、局域网流地址一键复制与关于 Continuum 弹窗。
 */
class MainActivity : AppCompatActivity() {

    companion object {
        private const val TAG = "MainActivity"
        private const val REPO_URL = "https://github.com/Sansi-34/phonevision-lab"
        private const val DOUBLE_TAP_WINDOW_MS = 550L
        private const val BURN_IN_SHIFT_EVERY_TICKS = 20
        private const val POWER_SAVE_BRIGHTNESS = 0.01f
    }

    private enum class UiState { IDLE, READY, STARTING, STREAMING, ERROR }

    // ---- 既有核心界面引用 ----
    private lateinit var preview: android.view.TextureView
    private lateinit var statusText: TextView
    private lateinit var startButton: Button
    private lateinit var stopButton: Button
    private lateinit var inferenceModeButton: Button

    // ---- Continuum 暗色工作台与快捷控制 ----
    private lateinit var statusPill: View
    private lateinit var statusDot: View
    private lateinit var statusBadgeText: TextView
    private lateinit var aboutButton: Button
    private lateinit var previewOverlay: View
    private lateinit var previewResChip: TextView
    private lateinit var switchLensButton: Button
    private lateinit var torchButton: Button
    private lateinit var powerSaveButton: Button
    private lateinit var errorBanner: TextView
    private lateinit var streamUrlText: TextView
    private lateinit var copyUrlButton: Button
    private lateinit var metricFpsValue: TextView
    private lateinit var metricFramesValue: TextView
    private lateinit var metricLatencyValue: TextView

    // ---- 省电防烧屏黑屏罩 ----
    private lateinit var powerSaveOverlay: View
    private lateinit var powerSaveContent: View
    private lateinit var veilStatusText: TextView
    private lateinit var veilHintText: TextView
    private var powerSaveActive = false
    private var savedScreenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
    private var lastVeilTapAtMs = 0L
    private var veilTickCount = 0

    // ---- 核心对象 ----
    private val frameStore = LatestFrameStore()
    private val cameraInfo = CameraInfo()
    private var cameraController: CameraController? = null
    private var mjpegServer: MjpegServer? = null

    private var uiState: UiState = UiState.IDLE
    private var lastError: String? = null

    private val refreshHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private val refreshRunnable = object : Runnable {
        override fun run() {
            refreshStatus()
            refreshHandler.postDelayed(this, 1000L)
        }
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            uiState = UiState.READY
            lastError = null
        } else {
            uiState = UiState.ERROR
            lastError = getString(R.string.err_no_camera_perm)
        }
        updateStartButtonState()
        refreshStatus()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        preview = findViewById(R.id.previewTexture)
        statusText = findViewById(R.id.statusText)
        startButton = findViewById(R.id.startButton)
        stopButton = findViewById(R.id.stopButton)
        inferenceModeButton = findViewById(R.id.inferenceModeButton)

        statusPill = findViewById(R.id.statusPill)
        statusDot = findViewById(R.id.statusDot)
        statusBadgeText = findViewById(R.id.statusBadgeText)
        aboutButton = findViewById(R.id.aboutButton)
        previewOverlay = findViewById(R.id.previewOverlay)
        previewResChip = findViewById(R.id.previewResChip)
        switchLensButton = findViewById(R.id.switchLensButton)
        torchButton = findViewById(R.id.torchButton)
        powerSaveButton = findViewById(R.id.powerSaveButton)
        errorBanner = findViewById(R.id.errorBanner)
        streamUrlText = findViewById(R.id.streamUrlText)
        copyUrlButton = findViewById(R.id.copyUrlButton)
        metricFpsValue = findViewById(R.id.metricFpsValue)
        metricFramesValue = findViewById(R.id.metricFramesValue)
        metricLatencyValue = findViewById(R.id.metricLatencyValue)

        powerSaveOverlay = findViewById(R.id.powerSaveOverlay)
        powerSaveContent = findViewById(R.id.powerSaveContent)
        veilStatusText = findViewById(R.id.veilStatusText)
        veilHintText = findViewById(R.id.veilHintText)

        startButton.setOnClickListener { startStreaming() }
        stopButton.setOnClickListener { stopStreaming() }
        inferenceModeButton.setOnClickListener { openInferenceMode() }
        copyUrlButton.setOnClickListener { copyStreamUrl() }
        aboutButton.setOnClickListener { showAboutDialog() }
        switchLensButton.setOnClickListener { onSwitchLensClicked() }
        torchButton.setOnClickListener { onToggleTorchClicked() }
        powerSaveButton.setOnClickListener { onEnterPowerSaveClicked() }
        powerSaveOverlay.setOnClickListener { onVeilTapped() }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (powerSaveActive) {
                    exitPowerSaveMode()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        preview.surfaceTextureListener = object : android.view.TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(
                surface: android.graphics.SurfaceTexture,
                width: Int,
                height: Int,
            ) {
                applyPreviewTransform()
                updateStartButtonState()
            }

            override fun onSurfaceTextureSizeChanged(
                surface: android.graphics.SurfaceTexture,
                width: Int,
                height: Int,
            ) {
                applyPreviewTransform()
            }

            override fun onSurfaceTextureDestroyed(surface: android.graphics.SurfaceTexture): Boolean {
                return true
            }

            override fun onSurfaceTextureUpdated(surface: android.graphics.SurfaceTexture) = Unit
        }

        // 初始化相机能力信息
        cameraInfo.deviceName = android.os.Build.MODEL
        cameraController = CameraController(this, preview, frameStore, cameraInfo)
        cameraController?.chooseSizeAndCapabilities()
        applyPreviewTransform()
        updateQuickControlButtons()

        requestCameraPermissionIfNeeded()

        refreshHandler.post(refreshRunnable)
        refreshStatus()
    }

    override fun onStop() {
        super.onStop()
        exitPowerSaveMode()
        stopStreaming()
    }

    override fun onDestroy() {
        refreshHandler.removeCallbacks(refreshRunnable)
        exitPowerSaveMode()
        stopStreaming()
        super.onDestroy()
    }

    // =====================================================================
    // 权限与防拉伸预览
    // =====================================================================

    private fun requestCameraPermissionIfNeeded() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            uiState = UiState.READY
            lastError = null
            updateStartButtonState()
            refreshStatus()
        } else {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun hasPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED

    private fun updateStartButtonState() {
        startButton.isEnabled =
            mjpegServer == null &&
                preview.isAvailable &&
                hasPermission()
    }

    private fun currentDisplayRotation(): Int {
        @Suppress("DEPRECATION")
        return windowManager.defaultDisplay?.rotation ?: Surface.ROTATION_0
    }

    private fun applyPreviewTransform() {
        PreviewTransform.applyToTextureView(
            preview,
            cameraInfo.width,
            cameraInfo.height,
            currentDisplayRotation(),
        )
    }

    // =====================================================================
    // 实用推流控制：前后摄切换 / 手电筒补光 / 省电防烧屏黑屏罩
    // =====================================================================

    private fun onSwitchLensClicked() {
        val controller = cameraController ?: return
        if (!controller.canSwitchLens()) {
            Toast.makeText(this, R.string.toast_lens_single, Toast.LENGTH_SHORT).show()
            return
        }
        val switched = controller.switchLens(restartIfRunning = mjpegServer != null) {
            runOnUiThread {
                applyPreviewTransform()
                updateQuickControlButtons()
                refreshStatus()
            }
        }
        if (switched) {
            applyPreviewTransform()
            updateQuickControlButtons()
            val lensLabel = getString(
                if (controller.lensFacing == CameraController.LensFacing.FRONT) {
                    R.string.ctrl_lens_front
                } else {
                    R.string.ctrl_lens_back
                }
            )
            Toast.makeText(this, getString(R.string.toast_lens_switched, lensLabel), Toast.LENGTH_SHORT).show()
            refreshStatus()
        }
    }

    private fun onToggleTorchClicked() {
        val controller = cameraController ?: return
        if (!controller.hasFlashUnit()) {
            Toast.makeText(this, R.string.toast_torch_na, Toast.LENGTH_SHORT).show()
            updateQuickControlButtons()
            return
        }
        val next = !controller.isTorchEnabled()
        controller.setTorchEnabled(next)
        updateQuickControlButtons()
    }

    private fun onEnterPowerSaveClicked() {
        if (mjpegServer == null) {
            Toast.makeText(this, R.string.toast_power_save_need_stream, Toast.LENGTH_SHORT).show()
            return
        }
        enterPowerSaveMode()
    }

    private fun enterPowerSaveMode() {
        if (powerSaveActive) return
        powerSaveActive = true
        veilTickCount = 0
        lastVeilTapAtMs = 0L
        savedScreenBrightness = window.attributes.screenBrightness
        window.attributes = window.attributes.apply {
            screenBrightness = POWER_SAVE_BRIGHTNESS
        }
        veilHintText.setText(R.string.veil_hint_idle)
        powerSaveContent.translationX = 0f
        powerSaveContent.translationY = 0f
        powerSaveOverlay.visibility = View.VISIBLE
        updateVeilStatus()
    }

    private fun exitPowerSaveMode() {
        if (!powerSaveActive) return
        powerSaveActive = false
        powerSaveOverlay.visibility = View.GONE
        window.attributes = window.attributes.apply {
            screenBrightness = savedScreenBrightness
        }
        lastVeilTapAtMs = 0L
    }

    private fun onVeilTapped() {
        val now = SystemClock.elapsedRealtime()
        if (now - lastVeilTapAtMs <= DOUBLE_TAP_WINDOW_MS) {
            exitPowerSaveMode()
        } else {
            lastVeilTapAtMs = now
            veilHintText.setText(R.string.veil_hint_tap_again)
        }
    }

    private fun updateVeilStatus() {
        if (!powerSaveActive) return
        val fpsText = if (cameraInfo.actualFps > 0) {
            String.format(Locale.US, "%.1f", cameraInfo.actualFps)
        } else {
            getString(R.string.metric_dash)
        }
        veilStatusText.text = getString(R.string.veil_status_fmt, fpsText, cameraInfo.frameCount)

        if (lastVeilTapAtMs > 0L && SystemClock.elapsedRealtime() - lastVeilTapAtMs > DOUBLE_TAP_WINDOW_MS) {
            lastVeilTapAtMs = 0L
            veilHintText.setText(R.string.veil_hint_idle)
        }

        // 每 20 秒轻微漂移文字位置，避免 OLED 静态像素烧屏
        veilTickCount++
        if (veilTickCount % BURN_IN_SHIFT_EVERY_TICKS == 0) {
            val maxShiftPx = 36f * resources.displayMetrics.density
            val (dx, dy) = PreviewTransform.burnInShiftPx(veilTickCount / BURN_IN_SHIFT_EVERY_TICKS, maxShiftPx)
            powerSaveContent.translationX = dx
            powerSaveContent.translationY = dy
        }
    }

    private fun updateQuickControlButtons() {
        val controller = cameraController
        val isFront = controller?.lensFacing == CameraController.LensFacing.FRONT
        switchLensButton.setText(if (isFront) R.string.ctrl_lens_front else R.string.ctrl_lens_back)
        switchLensButton.isEnabled = controller?.canSwitchLens() == true

        val hasFlash = controller?.hasFlashUnit() == true
        val torchOn = controller?.isTorchEnabled() == true
        torchButton.isEnabled = hasFlash
        if (!hasFlash) {
            torchButton.setText(R.string.ctrl_torch_na)
            torchButton.setBackgroundResource(R.drawable.bg_btn_secondary)
            torchButton.setTextColor(ContextCompat.getColorStateList(this, R.color.btn_secondary_text_color))
        } else if (torchOn) {
            torchButton.setText(R.string.ctrl_torch_on)
            torchButton.setBackgroundResource(R.drawable.bg_btn_amber_active)
            torchButton.setTextColor(ContextCompat.getColor(this, R.color.status_amber))
        } else {
            torchButton.setText(R.string.ctrl_torch_off)
            torchButton.setBackgroundResource(R.drawable.bg_btn_secondary)
            torchButton.setTextColor(ContextCompat.getColorStateList(this, R.color.btn_secondary_text_color))
        }

        powerSaveButton.isEnabled = mjpegServer != null
    }

    // =====================================================================
    // 推流
    // =====================================================================

    private fun startStreaming() {
        if (!hasPermission()) {
            uiState = UiState.ERROR
            lastError = getString(R.string.err_missing_camera_perm)
            refreshStatus()
            return
        }
        if (!preview.isAvailable) {
            uiState = UiState.ERROR
            lastError = getString(R.string.err_surface_not_ready)
            refreshStatus()
            return
        }
        val controller = cameraController
        if (controller == null) {
            uiState = UiState.ERROR
            lastError = getString(R.string.err_controller_uninit)
            refreshStatus()
            return
        }
        if (mjpegServer != null) {
            uiState = UiState.ERROR
            lastError = getString(R.string.err_already_streaming)
            refreshStatus()
            return
        }

        uiState = UiState.STARTING
        lastError = null
        refreshStatus()

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        mjpegServer = MjpegServer(Config.PORT, frameStore, cameraInfo).also { server ->
            try {
                server.start()
            } catch (e: java.io.IOException) {
                Log.e(TAG, "server start failed", e)
                uiState = UiState.ERROR
                lastError = getString(R.string.err_http_start_failed, e.message ?: "IOException")
                refreshStatus()
                mjpegServer = null
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                updateStartButtonState()
                stopButton.isEnabled = false
                updateQuickControlButtons()
                return
            }
        }

        startButton.isEnabled = false
        stopButton.isEnabled = true
        updateQuickControlButtons()

        cameraController?.onStateChanged = { state, message ->
            runOnUiThread {
                when (state) {
                    CameraController.State.STREAMING -> {
                        uiState = UiState.STREAMING
                        applyPreviewTransform()
                    }
                    CameraController.State.ERROR -> {
                        uiState = UiState.ERROR
                        lastError = message
                        handleCameraError()
                    }
                    else -> {}
                }
                updateQuickControlButtons()
                refreshStatus()
            }
        }
        controller.start {}
    }

    private fun stopStreaming() {
        exitPowerSaveMode()
        mjpegServer?.stop()
        mjpegServer = null
        cameraController?.stop()
        cameraController?.onStateChanged = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        updateStartButtonState()
        stopButton.isEnabled = false
        updateQuickControlButtons()
        uiState = if (hasPermission()) UiState.READY else UiState.IDLE
        refreshStatus()
    }

    private fun openInferenceMode() {
        stopStreaming()
        val intent = Intent(this, InferenceActivity::class.java)
        wifiIpAddress()?.let { intent.putExtra(InferenceActivity.EXTRA_DEVICE_HOST, it) }
        startActivity(intent)
    }

    private fun handleCameraError() {
        exitPowerSaveMode()
        mjpegServer?.stop()
        mjpegServer = null
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        updateStartButtonState()
        stopButton.isEnabled = false
        updateQuickControlButtons()
    }

    // =====================================================================
    // 便捷交互：复制流地址与关于 Continuum 弹窗
    // =====================================================================

    private fun copyStreamUrl() {
        val ip = wifiIpAddress()
        if (ip == null) {
            Toast.makeText(this, R.string.toast_no_ip_copy, Toast.LENGTH_SHORT).show()
            return
        }
        val url = "http://$ip:${Config.PORT}/stream"
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        clipboard?.setPrimaryClip(ClipData.newPlainText("Continuum Stream URL", url))
        Toast.makeText(this, getString(R.string.toast_copied_url, url), Toast.LENGTH_SHORT).show()
    }

    private fun showAboutDialog() {
        val versionName = try {
            @Suppress("DEPRECATION")
            packageManager.getPackageInfo(packageName, 0).versionName ?: "0.2.0-alpha.1"
        } catch (_: Exception) {
            "0.2.0-alpha.1"
        }
        AlertDialog.Builder(this)
            .setTitle(R.string.about_title)
            .setMessage(getString(R.string.about_body, versionName))
            .setPositiveButton(R.string.about_open_github) { _, _ ->
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(REPO_URL)))
                } catch (e: Exception) {
                    Log.w(TAG, "Unable to open repository URL", e)
                }
            }
            .setNegativeButton(R.string.about_close, null)
            .show()
    }

    // =====================================================================
    // UI 渲染
    // =====================================================================

    private fun refreshStatus() {
        when (uiState) {
            UiState.STREAMING -> {
                statusPill.setBackgroundResource(R.drawable.bg_pill_green)
                statusDot.setBackgroundResource(R.drawable.dot_status_green)
                statusBadgeText.setText(R.string.state_streaming)
                statusBadgeText.setTextColor(ContextCompat.getColor(this, R.color.status_green))
            }
            UiState.STARTING -> {
                statusPill.setBackgroundResource(R.drawable.bg_pill_amber)
                statusDot.setBackgroundResource(R.drawable.dot_status_amber)
                statusBadgeText.setText(R.string.state_starting)
                statusBadgeText.setTextColor(ContextCompat.getColor(this, R.color.status_amber))
            }
            UiState.READY -> {
                statusPill.setBackgroundResource(R.drawable.bg_pill_blue)
                statusDot.setBackgroundResource(R.drawable.dot_status_blue)
                statusBadgeText.setText(R.string.state_ready)
                statusBadgeText.setTextColor(ContextCompat.getColor(this, R.color.status_blue))
            }
            UiState.ERROR -> {
                statusPill.setBackgroundResource(R.drawable.bg_pill_red)
                statusDot.setBackgroundResource(R.drawable.dot_status_red)
                statusBadgeText.setText(R.string.state_error)
                statusBadgeText.setTextColor(ContextCompat.getColor(this, R.color.status_red))
            }
            UiState.IDLE -> {
                statusPill.setBackgroundResource(R.drawable.bg_pill_neutral)
                statusDot.setBackgroundResource(R.drawable.dot_status_neutral)
                statusBadgeText.setText(R.string.state_idle)
                statusBadgeText.setTextColor(ContextCompat.getColor(this, R.color.text_secondary))
            }
        }

        val isActive = uiState == UiState.STREAMING || uiState == UiState.STARTING
        previewOverlay.visibility = if (isActive) View.GONE else View.VISIBLE
        val lensShort = getString(
            if (cameraInfo.lensFacing == "front") R.string.ctrl_lens_front else R.string.ctrl_lens_back
        )
        val resText = if (cameraInfo.width > 0 && cameraInfo.height > 0) {
            "$lensShort · ${cameraInfo.width}×${cameraInfo.height} · ${cameraInfo.requestedFps}fps"
        } else {
            lensShort
        }
        previewResChip.text = resText

        val err = lastError
        if (err != null) {
            errorBanner.visibility = View.VISIBLE
            errorBanner.text = err
        } else {
            errorBanner.visibility = View.GONE
        }

        val ip = wifiIpAddress()
        if (ip != null) {
            streamUrlText.text = "http://$ip:${Config.PORT}/stream"
            streamUrlText.setTextColor(ContextCompat.getColor(this, R.color.text_primary))
        } else {
            streamUrlText.setText(R.string.endpoint_no_ip)
            streamUrlText.setTextColor(ContextCompat.getColor(this, R.color.text_tertiary))
        }

        val fpsText = if (cameraInfo.actualFps > 0) {
            String.format(Locale.US, "%.1f", cameraInfo.actualFps)
        } else {
            getString(R.string.metric_dash)
        }
        metricFpsValue.text = fpsText
        metricFpsValue.setTextColor(
            ContextCompat.getColor(
                this,
                if (uiState == UiState.STREAMING) R.color.status_green else R.color.text_primary
            )
        )
        metricFramesValue.text = if (cameraInfo.frameCount > 0) {
            cameraInfo.frameCount.toString()
        } else {
            "0"
        }
        metricLatencyValue.text = String.format(
            Locale.US,
            "%.0f/%.0fms",
            cameraInfo.minFrameMs,
            cameraInfo.stallMs,
        )

        val note = if (cameraInfo.resolutionNote.isNotEmpty()) " (${cameraInfo.resolutionNote})" else ""
        val diag = String.format(
            Locale.US,
            "IP %s · %dx%d%s · AE %d-%d fps",
            ip ?: "—",
            cameraInfo.width,
            cameraInfo.height,
            note,
            cameraInfo.fpsRangeLo,
            cameraInfo.fpsRangeHi,
        )
        statusText.text = diag

        updateVeilStatus()
    }

    private fun wifiIpAddress(): String? {
        return try {
            val candidates = NetworkInterface.getNetworkInterfaces().toList()
                .filter { it.isUp && !it.isLoopback }

            val wlanAddr = candidates.asSequence()
                .filter { it.name.contains(Config.IP_IGNORED_PREFIX, ignoreCase = true) }
                .mapNotNull { privateIpv4(it) }
                .firstOrNull()
            wlanAddr ?: candidates.asSequence()
                .mapNotNull { privateIpv4(it) }
                .firstOrNull()
        } catch (e: Exception) {
            Log.w(TAG, "read IP failed", e)
            null
        }
    }

    private fun privateIpv4(nic: NetworkInterface): String? {
        return nic.inetAddresses.toList()
            .asSequence()
            .filterIsInstance<Inet4Address>()
            .map { it.hostAddress }
            .filter { addr ->
                addr != null &&
                    !addr.startsWith("169.254.") &&
                    !addr.startsWith("0.") &&
                    isPrivateIpv4(addr)
            }
            .firstOrNull()
    }

    private fun isPrivateIpv4(ip: String): Boolean {
        val parts = ip.split(".")
        if (parts.size != 4) return false
        val first = parts[0].toIntOrNull() ?: return false
        val second = parts[1].toIntOrNull() ?: return false
        return first == 10 ||
            (first == 172 && second in 16..31) ||
            (first == 192 && second == 168)
    }
}
