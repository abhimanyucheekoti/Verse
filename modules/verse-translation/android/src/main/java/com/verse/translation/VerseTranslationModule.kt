package com.verse.translation

import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

class VerseTranslationModule : Module() {
  private class Session(val translator: Translator, val promise: Promise) {
    val finished = AtomicBoolean(false)
  }

  private val sessions = ConcurrentHashMap<String, Session>()

  override fun definition() = ModuleDefinition {
    Name("VerseTranslation")

    AsyncFunction("getSupportedLanguages") {
      TranslateLanguage.getAllLanguages().toList()
    }

    AsyncFunction("translate") { id: String, source: String, target: String, lines: List<String>, promise: Promise ->
      val supported = TranslateLanguage.getAllLanguages()
      if (id.isBlank() || source == target || !supported.contains(source) || !supported.contains(target) ||
        lines.isEmpty() || lines.size > 2000 || lines.any { it.length > 2000 } || lines.sumOf { it.length } > 1_000_000
      ) {
        promise.reject("ERR_TRANSLATION_INPUT", "Choose different supported languages and valid lyric lines.", null)
        return@AsyncFunction
      }

      val translator = Translation.getClient(
        TranslatorOptions.Builder().setSourceLanguage(source).setTargetLanguage(target).build()
      )
      val session = Session(translator, promise)
      if (sessions.putIfAbsent(id, session) != null) {
        translator.close()
        promise.reject("ERR_TRANSLATION_BUSY", "This translation is already running.", null)
        return@AsyncFunction
      }

      // The user consents before this call. Existing models work without a network;
      // first-use downloads wait for Wi-Fi rather than consuming mobile data.
      synchronized(session) {
        if (!session.finished.get()) {
          try {
            translator.downloadModelIfNeeded(DownloadConditions.Builder().requireWifi().build())
              .addOnSuccessListener {
                if (!session.finished.get()) translateNext(id, session, lines, 0, mutableListOf())
              }
              .addOnFailureListener { error ->
                fail(id, session, "ERR_TRANSLATION_MODEL", "Could not prepare language models. Connect to Wi-Fi and retry.", error)
              }
          } catch (error: Exception) {
            fail(id, session, "ERR_TRANSLATION_MODEL", "Could not prepare language models. Connect to Wi-Fi and retry.", error)
          }
        }
      }
    }

    AsyncFunction("cancel") { id: String ->
      sessions[id]?.let { fail(id, it, "ERR_TRANSLATION_CANCELLED", "Translation cancelled.", null) }
    }

    OnDestroy {
      sessions.forEach { (id, session) ->
        fail(id, session, "ERR_TRANSLATION_CANCELLED", "Translation cancelled.", null)
      }
    }
  }

  private fun translateNext(id: String, session: Session, lines: List<String>, index: Int, output: MutableList<String>) {
    synchronized(session) {
      try {
        if (session.finished.get()) return
        if (index == lines.size) {
          if (session.finished.compareAndSet(false, true)) {
            sessions.remove(id, session)
            session.translator.close()
            session.promise.resolve(output)
          }
          return
        }
        // Run one line at a time, preserving alignment and avoiding thousands of
        // simultaneous native tasks when a complete song is translated.
        session.translator.translate(lines[index])
          .addOnSuccessListener { translated ->
            if (!session.finished.get()) {
              output.add(translated)
              translateNext(id, session, lines, index + 1, output)
            }
          }
          .addOnFailureListener { error ->
            fail(id, session, "ERR_TRANSLATION_FAILED", "On-device translation failed. Please retry.", error)
          }
      } catch (error: Exception) {
        fail(id, session, "ERR_TRANSLATION_FAILED", "On-device translation failed. Please retry.", error)
      }
    }
  }

  private fun fail(id: String, session: Session, code: String, message: String, error: Throwable?) {
    synchronized(session) {
      if (session.finished.compareAndSet(false, true)) {
        sessions.remove(id, session)
        session.translator.close()
        session.promise.reject(code, message, error)
      }
    }
  }
}
