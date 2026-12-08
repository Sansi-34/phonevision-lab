package com.phonevisionlab.app

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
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
 * 职责：申请摄像头权限、管理相机/服务器生命周期、以暗色仪表卡片实时展示推流状态、
 * 一键复制局域网流地址、绑定“开始推流 / 停止推流”与“本机 AI 推理”入口、提供关于弹窗。
 *
 * 行为契约（与既有版本保持完全一致）：
 *   - 权限与 TextureView 就绪后只启用开始按钮，由用户主动点击推流，不自动开始。
 *   - 屏幕常亮用 FLAG_KEEP_SCREEN_ON：开始推流时设置、停止时清除。
 *   - onStop() 进入后台即停止相机和 HTTP Server；onDestroy() 做幂等清理。
 *   - IP 选择优先“名称含 wlan 的已启用网卡上的私有 IPv4”，再回退其他私有 IPv4。
 */
class MainActivity : AppCompatActivity() {

    companion object {
        private const val TAG = "MainActivity"
        private const val REPO_URL = "https://github.com/Sansi-34/phonevision-lab"
    }

    private enum class UiState { IDLE, READY, STARTING, STREAMING, ERROR }

    // ---- 既有核心界面引用 ----
    private lateinit var preview: android.view.TextureView
    private lateinit var statusText: TextView
    private lateinit var startButton: Button
    private lateinit var stopButton: Button
    private lateinit var inferenceModeButton: Button

    // ---- Continuum 暗色工作台增强控件 ----
    private lateinit var statusPill: View
    private lateinit var statusDot: View
    private lateinit var statusBadgeText: TextView
    private lateinit var aboutButton: Button
    private lateinit var previewOverlay: View
    private lateinit var previewResChip: TextView
    private lateinit var errorBanner: TextView
    private lateinit var streamUrlText: TextView
    private lateinit var copyUrlButton: Button
    private lateinit var metricFpsValue: TextView
    private lateinit var metricFramesValue: TextView
    private lateinit var metricLatencyValue: TextView

    // ---- 核心对象 ----
    private val frameStore = LatestFrameStore()
    private val cameraInfo = CameraInfo()
    private var cameraController: CameraController? = null
    private var mjpegServer: MjpegServer? = null

    /** 当前推流状态枚举与错误信息 */
    private var uiState: UiState = UiState.IDLE
    private var lastError: String? = null

    /** 每秒刷新一次状态区，让 FPS 等实时数据动起来 */
    private val refreshHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private val refreshRunnable = object : Runnable {
        override fun run() {
            refreshStatus()
            refreshHandler.postDelayed(this, 1000L)
        }
    }

    // ---- 权限申请 ----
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
        errorBanner = findViewById(R.id.errorBanner)
        streamUrlText = findViewById(R.id.streamUrlText)
        copyUrlButton = findViewById(R.id.copyUrlButton)
        metricFpsValue = findViewById(R.id.metricFpsValue)
        metricFramesValue = findViewById(R.id.metricFramesValue)
        metricLatencyValue = findViewById(R.id.metricLatencyValue)

        startButton.setOnClickListener { startStreaming() }
        stopButton.setOnClickListener { stopStreaming() }
        inferenceModeButton.setOnClickListener { openInferenceMode() }
        copyUrlButton.setOnClickListener { copyStreamUrl() }
        aboutButton.setOnClickListener { showAboutDialog() }

        preview.surfaceTextureListener = object : android.view.TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(
                surface: android.graphics.SurfaceTexture,
                width: Int,
                height: Int,
            ) {
                updateStartButtonState()
            }

            override fun onSurfaceTextureSizeChanged(
                surface: android.graphics.SurfaceTexture,
                width: Int,
                height: Int,
            ) = Unit

            override fun onSurfaceTextureDestroyed(surface: android.graphics.SurfaceTexture): Boolean {
                return true
            }

            override fun onSurfaceTextureUpdated(surface: android.graphics.SurfaceTexture) = Unit
        }

        // 初始化相机能力信息
        cameraInfo.deviceName = android.os.Build.MODEL
        cameraController = CameraController(this, preview, frameStore, cameraInfo)
        cameraController?.chooseSizeAndCapabilities()

        requestCameraPermissionIfNeeded()

        // 启动状态区定时刷新
        refreshHandler.post(refreshRunnable)
        refreshStatus()
    }

    override fun onStop() {
        super.onStop()
        stopStreaming()
    }

    override fun onDestroy() {
        refreshHandler.removeCallbacks(refreshRunnable)
        stopStreaming()
        super.onDestroy()
    }

    // =====================================================================
    // 权限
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

        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        mjpegServer = MjpegServer(Config.PORT, frameStore, cameraInfo).also { server ->
            try {
                server.start()
            } catch (e: java.io.IOException) {
                Log.e(TAG, "server start failed", e)
                uiState = UiState.ERROR
                lastError = getString(R.string.err_http_start_failed, e.message ?: "IOException")
                refreshStatus()
                mjpegServer = null
                window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                updateStartButtonState()
                stopButton.isEnabled = false
                return
            }
        }

        startButton.isEnabled = false
        stopButton.isEnabled = true

        cameraController?.onStateChanged = { state, message ->
            runOnUiThread {
                when (state) {
                    CameraController.State.STREAMING -> {
                        uiState = UiState.STREAMING
                    }
                    CameraController.State.ERROR -> {
                        uiState = UiState.ERROR
                        lastError = message
                        handleCameraError()
                    }
                    else -> {}
                }
                refreshStatus()
            }
        }
        controller.start {}
    }

    private fun stopStreaming() {
        mjpegServer?.stop()
        mjpegServer = null
        cameraController?.stop()
        cameraController?.onStateChanged = null
        window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        updateStartButtonState()
        stopButton.isEnabled = false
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
        mjpegServer?.stop()
        mjpegServer = null
        window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        updateStartButtonState()
        stopButton.isEnabled = false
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
        // 1. 顶部动态状态胶囊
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

        // 2. 预览待机遮罩与分辨率胶囊
        val isActive = uiState == UiState.STREAMING || uiState == UiState.STARTING
        previewOverlay.visibility = if (isActive) View.GONE else View.VISIBLE
        val resText = if (cameraInfo.width > 0 && cameraInfo.height > 0) {
            "${cameraInfo.width}×${cameraInfo.height} · ${cameraInfo.requestedFps}fps"
        } else {
            getString(R.string.metric_dash)
        }
        previewResChip.text = resText

        // 3. 错误横幅
        val err = lastError
        if (err != null) {
            errorBanner.visibility = View.VISIBLE
            errorBanner.text = err
        } else {
            errorBanner.visibility = View.GONE
        }

        // 4. 推流地址卡片
        val ip = wifiIpAddress()
        if (ip != null) {
            streamUrlText.text = "http://$ip:${Config.PORT}/stream"
            streamUrlText.setTextColor(ContextCompat.getColor(this, R.color.text_primary))
        } else {
            streamUrlText.setText(R.string.endpoint_no_ip)
            streamUrlText.setTextColor(ContextCompat.getColor(this, R.color.text_tertiary))
        }

        // 5. 三格遥测仪表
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

        // 6. 底部精简诊断明细（保留原 statusText）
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
    }

    /**
     * 选择局域网 IP：优先“名称含 wlan 的已启用网卡”上的私有 IPv4；
     * 找不到再回退到其他非回环私有 IPv4（排除 APIPA 169.254.x）。
     */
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
