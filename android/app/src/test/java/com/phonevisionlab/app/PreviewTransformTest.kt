package com.phonevisionlab.app

import android.view.Surface
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/**
 * PreviewTransform 单元测试：验证竖屏/横屏等比居中防拉伸缩放矩阵参数，
 * 以及 OLED 防烧屏周期性漂移坐标的边界与周期性。
 */
class PreviewTransformTest {

    @Test
    fun portraitExact3to4RatioHasUnitScale() {
        // 640x480 传感器在竖屏中自然内容为 480x640（3:4）；视图恰好为 300x400（3:4）
        val p = PreviewTransform.computeFitCenter(
            viewWidth = 300,
            viewHeight = 400,
            bufferWidth = 640,
            bufferHeight = 480,
            displayRotation = Surface.ROTATION_0,
        )
        assertEquals(1f, p.scaleX, 1e-4f)
        assertEquals(1f, p.scaleY, 1e-4f)
        assertEquals(0f, p.rotationDegrees, 1e-4f)
        assertEquals(150f, p.pivotX, 1e-4f)
        assertEquals(200f, p.pivotY, 1e-4f)
    }

    @Test
    fun portraitWiderViewShrinksHorizontallyToPreventStretch() {
        // 视图 1000x1000 (1:1) 宽于 3:4 竖向内容：高度铺满 (scaleY=1)，宽度收缩为 0.75
        val p = PreviewTransform.computeFitCenter(
            viewWidth = 1000,
            viewHeight = 1000,
            bufferWidth = 640,
            bufferHeight = 480,
            displayRotation = Surface.ROTATION_0,
        )
        assertEquals(0.75f, p.scaleX, 1e-4f)
        assertEquals(1.0f, p.scaleY, 1e-4f)
        // 缩放后实际视觉宽高比应严格等于 3:4 (0.75)
        val renderedRatio = (1000f * p.scaleX) / (1000f * p.scaleY)
        assertEquals(0.75f, renderedRatio, 1e-4f)
    }

    @Test
    fun portraitTallerViewShrinksVerticallyToPreventStretch() {
        // 视图 600x1200 (0.5) 瘦高于 3:4 内容：宽度铺满 (scaleX=1)，高度收缩为 0.5 / 0.75 = 2/3
        val p = PreviewTransform.computeFitCenter(
            viewWidth = 600,
            viewHeight = 1200,
            bufferWidth = 640,
            bufferHeight = 480,
            displayRotation = Surface.ROTATION_0,
        )
        assertEquals(1.0f, p.scaleX, 1e-4f)
        assertEquals(2f / 3f, p.scaleY, 1e-4f)
        val renderedRatio = (600f * p.scaleX) / (1200f * p.scaleY)
        assertEquals(0.75f, renderedRatio, 1e-4f)
    }

    @Test
    fun landscapeRotationSetsCorrectRotationDegrees() {
        val p90 = PreviewTransform.computeFitCenter(
            viewWidth = 800,
            viewHeight = 600,
            bufferWidth = 640,
            bufferHeight = 480,
            displayRotation = Surface.ROTATION_90,
        )
        val p270 = PreviewTransform.computeFitCenter(
            viewWidth = 800,
            viewHeight = 600,
            bufferWidth = 640,
            bufferHeight = 480,
            displayRotation = Surface.ROTATION_270,
        )
        assertEquals(270f, p90.rotationDegrees, 1e-4f)
        assertEquals(90f, p270.rotationDegrees, 1e-4f)
    }

    @Test
    fun zeroOrInvalidDimensionsFallbackSafelyToIdentity() {
        val p = PreviewTransform.computeFitCenter(0, 400, 640, 480)
        assertEquals(1f, p.scaleX, 1e-4f)
        assertEquals(1f, p.scaleY, 1e-4f)
        assertEquals(0f, p.rotationDegrees, 1e-4f)

        val p2 = PreviewTransform.computeFitCenter(400, 600, 0, 0)
        assertEquals(1f, p2.scaleX, 1e-4f)
        assertEquals(1f, p2.scaleY, 1e-4f)
    }

    @Test
    fun burnInShiftStaysWithinBoundsAndVariesAcrossSteps() {
        val maxShift = 40f
        val positions = (0 until 9).map { step ->
            val (dx, dy) = PreviewTransform.burnInShiftPx(step, maxShift)
            assertTrue("dx out of bounds: $dx", abs(dx) <= maxShift)
            assertTrue("dy out of bounds: $dy", abs(dy) <= maxShift)
            dx to dy
        }.toSet()
        assertEquals("9 steps should visit 9 distinct positions", 9, positions.size)

        // 负 step 与周期循环应安全不越界
        val (negDx, negDy) = PreviewTransform.burnInShiftPx(-1, maxShift)
        assertTrue(abs(negDx) <= maxShift && abs(negDy) <= maxShift)
        assertEquals(PreviewTransform.burnInShiftPx(0, maxShift), PreviewTransform.burnInShiftPx(9, maxShift))
        assertEquals(0f to 0f, PreviewTransform.burnInShiftPx(3, 0f))
    }
}
