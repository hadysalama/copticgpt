package com.hadysalama.copticgpt

import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.ExperimentalApi
import com.google.ai.edge.litertlm.ExperimentalFlags
import java.util.concurrent.CancellationException
import java.util.concurrent.atomic.AtomicBoolean

/** Keep Google's Kotlin runtime types out of the Java 21 Capacitor bridge. */
@OptIn(ExperimentalApi::class)
internal class NativeGemma(path: String, context: Int, largeModel: Boolean) : AutoCloseable {
    private val engine = Engine(EngineConfig(
        modelPath = path,
        backend = Backend.CPU(threadCount = 2),
        maxNumTokens = context,
        cacheDir = ":nocache",
    ))
    private var active: Conversation? = null

    init {
        // Avoid the extra XNNPACK weight repacking for large Gallery models.
        // Keep the standard CPU backend for smaller block-quantized files.
        ExperimentalFlags.enableYnnpack = largeModel
        engine.initialize()
    }

    fun answer(system: String, prompt: String, cancelled: AtomicBoolean): String {
        val config = ConversationConfig(
            systemInstruction = system.takeIf { it.isNotEmpty() }?.let { Contents.of(it) },
            automaticToolCalling = false,
        )
        return engine.createConversation(config).use { conversation ->
            synchronized(this) {
                if (cancelled.get()) throw CancellationException()
                active = conversation
            }
            try {
                conversation.sendMessage(prompt).contents.contents
                    .filterIsInstance<Content.Text>()
                    .joinToString("") { it.text }
                    .trim()
            } finally {
                synchronized(this) { active = null }
            }
        }
    }

    @Synchronized
    fun cancel() {
        active?.cancelProcess()
    }

    override fun close() {
        if (engine.isInitialized()) engine.close()
    }
}
