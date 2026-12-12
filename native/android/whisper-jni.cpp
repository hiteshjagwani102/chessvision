#include <jni.h>
#include <string>
#include <mutex>
#include "whisper.h"

static whisper_context * g_ctx = nullptr;
static std::mutex g_mutex;

extern "C" JNIEXPORT jboolean JNICALL
Java_com_hiteshjagwani102_chessvision_NativeWhisperPlugin_nativeInit(JNIEnv *env, jclass, jstring modelPath) {
    const char *path = env->GetStringUTFChars(modelPath, nullptr);
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_ctx) whisper_free(g_ctx);
    whisper_context_params cp = whisper_context_default_params();
    cp.use_gpu = false;
    g_ctx = whisper_init_from_file_with_params(path, cp);
    env->ReleaseStringUTFChars(modelPath, path);
    return g_ctx != nullptr ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_hiteshjagwani102_chessvision_NativeWhisperPlugin_nativeTranscribe(JNIEnv *env, jclass, jfloatArray audio) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (!g_ctx) return env->NewStringUTF("");
    jsize n = env->GetArrayLength(audio);
    jfloat *samples = env->GetFloatArrayElements(audio, nullptr);
    whisper_full_params params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    params.print_realtime = false;
    params.print_progress = false;
    params.print_timestamps = false;
    params.print_special = false;
    params.translate = false;
    params.language = "en";
    params.n_threads = 4;
    params.no_context = true;
    params.single_segment = true;
    params.no_speech_thold = 0.25f;
    params.initial_prompt = "Chessboard coordinates. The speaker is naming one square using a letter A through H followed by a number one through eight. Possible answers include A1, B2, C3, D4, E5, F6, G7, and H8.";
    params.suppress_blank = true;
    int rc = whisper_full(g_ctx, params, samples, n);
    env->ReleaseFloatArrayElements(audio, samples, JNI_ABORT);
    if (rc != 0) return env->NewStringUTF("");
    std::string result;
    for (int i = 0; i < whisper_full_n_segments(g_ctx); ++i) result += whisper_full_get_segment_text(g_ctx, i);
    return env->NewStringUTF(result.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_com_hiteshjagwani102_chessvision_NativeWhisperPlugin_nativeRelease(JNIEnv *, jclass) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_ctx) { whisper_free(g_ctx); g_ctx = nullptr; }
}
