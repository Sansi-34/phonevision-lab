package com.phonevisionlab.app

import android.graphics.Matrix
import android.view.Surface
import android.view.TextureView
import kotlin.math.max
import kotlin.math.min

/**
 * Continuum (PhoneVision Lab) — 预览防拉伸变换与防烧屏漂移计算（纯数学可单测）。
 *
 * 职责：
 *   1. 根据 TextureView 尺寸、相机缓冲分辨率与屏幕旋转角，计算等比居中（Fit-Center）
 *      的变换参数，确保手机端预览画面绝不拉伸变形，且视野边界与推流 JPEG 帧完全一致。
 *   2. 计算省电黑屏罩低亮度提示文字的周期性微漂移偏移量，避免 OLED 屏幕长时间静态像素烧屏。
 */
object PreviewTransform {

    data class Params(
        val scaleX: Float,
        val scaleY: Float,
        val rotationDegrees: Float,
        val pivotX: Float,
        val pivotY: Float,
    )

    /**
     * 计算 Fit-Center（等比完整居中）变换参数。
     *
     * 说明：
     *   - 竖屏（ROTATION_0 / ROTATION_180）下，Camera2 传感器缓冲（通常宽>高，如 640x480）
     *     在 TextureView 里会先经系统旋转为竖向内容（contentW = min, contentH = max），
     *     再被默认拉伸填满 (viewW, viewH)。
     *   - 因此按 contentRatio = contentW / contentH 与 viewRatio = viewW / viewH 的比值
     *     向内收缩较长一侧，即可得到零变形、零裁切的等比居中预览。
     */
    fun computeFitCenter(
        viewWidth: Int,
        viewHeight: Int,
        bufferWidth: Int,
        bufferHeight: Int,
        displayRotation: Int = Surface.ROTATION_0,
    ): Params {
        val pivotX = viewWidth / 2f
        val pivotY = viewHeight / 2f
        if (viewWidth <= 0 || viewHeight <= 0 || bufferWidth <= 0 || bufferHeight <= 0) {
            return Params(1f, 1f, 0f, pivotX, pivotY)
        }

        val isLandscapeRotation =
            displayRotation == Surface.ROTATION_90 || displayRotation == Surface.ROTATION_270

        val contentW: Float
        val contentH: Float
        val rotationDegrees: Float
        if (isLandscapeRotation) {
            contentW = max(bufferWidth, bufferHeight).toFloat()
            contentH = min(bufferWidth, bufferHeight).toFloat()
            rotationDegrees = if (displayRotation == Surface.ROTATION_90) 270f else 90f
        } else {
            contentW = min(bufferWidth, bufferHeight).toFloat()
            contentH = max(bufferWidth, bufferHeight).toFloat()
            rotationDegrees = if (displayRotation == Surface.ROTATION_180) 180f else 0f
        }

        val viewRatio = viewWidth.toFloat() / viewHeight.toFloat()
        val contentRatio = contentW / contentH

        var scaleX = 1f
        var scaleY = 1f
        if (viewRatio > contentRatio) {
            // 预览框比画面更宽：高度铺满，宽度按比例收窄
            scaleX = contentRatio / viewRatio
        } else if (viewRatio < contentRatio) {
            // 预览框比画面更瘦高：宽度铺满，高度按比例收窄
            scaleY = viewRatio / contentRatio
        }

        if (isLandscapeRotation) {
            // 横屏旋转 90/270 度前需补偿视图自身宽高交换比例
            val swap = viewHeight.toFloat() / viewWidth.toFloat()
            scaleX *= swap
            scaleY /= swap
        }

        return Params(
            scaleX = scaleX,
            scaleY = scaleY,
            rotationDegrees = rotationDegrees,
            pivotX = pivotX,
            pivotY = pivotY,
        )
    }

    /** 将防拉伸变换矩阵直接应用到 TextureView（必须在主线程调用）。 */
    fun applyToTextureView(
        textureView: TextureView,
        bufferWidth: Int,
        bufferHeight: Int,
        displayRotation: Int = Surface.ROTATION_0,
    ) {
        val w = textureView.width
        val h = textureView.height
        if (w <= 0 || h <= 0 || bufferWidth <= 0 || bufferHeight <= 0) return

        val p = computeFitCenter(w, h, bufferWidth, bufferHeight, displayRotation)
        val matrix = Matrix()
        matrix.setScale(p.scaleX, p.scaleY, p.pivotX, p.pivotY)
        if (p.rotationDegrees != 0f) {
            matrix.postRotate(p.rotationDegrees, p.pivotX, p.pivotY)
        }
        textureView.setTransform(matrix)
    }

    /**
     * 计算省电防烧屏提示文字的周期性微漂移偏移量（像素），按 step 确定性循环 9 宫格偏移，
     * 避免静态文字长时间停留在同一组 OLED 像素上。
     */
    fun burnInShiftPx(step: Int, maxShiftPx: Float): Pair<Float, Float> {
        if (maxShiftPx <= 0f) return 0f to 0f
        val pattern = arrayOf(
            0f to 0f,
            -0.6f to -0.8f,
            0.7f to -0.5f,
            -0.8f to 0.4f,
            0.5f to 0.9f,
            0.0f to -0.9f,
            -0.5f to 0.8f,
            0.8f to 0.2f,
            -0.3f to -0.4f,
        )
        val idx = ((step % pattern.size) + pattern.size) % pattern.size
        val (fx, fy) = pattern[idx]
        return (fx * maxShiftPx) to (fy * maxShiftPx)
    }
}
