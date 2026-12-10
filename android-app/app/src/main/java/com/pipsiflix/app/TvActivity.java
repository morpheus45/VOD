package com.pipsiflix.app;

import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.util.Log;
import android.graphics.SurfaceTexture;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.Surface;
import android.view.TextureView;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceError;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.net.http.SslError;
import androidx.annotation.RequiresApi;
import android.widget.FrameLayout;
import android.widget.Toast;
import org.json.JSONArray;

import androidx.annotation.OptIn;
import androidx.core.content.FileProvider;
import androidx.fragment.app.FragmentActivity;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;

import java.io.File;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;

/**
 * PIPSILY — Activité Android TV / Google TV  v5
 *
 * Corrections v5 :
 *  - MIXED_CONTENT_ALWAYS_ALLOW  → flux HTTP lisibles depuis page HTTPS
 *  - openInVlc() ajouté
 *  - clearCache() / getApkVersion() / downloadAndInstall() ajoutés
 *  - PIPSILY_NATIVE injecté (+ compat PIPSIFLIX_NATIVE)
 */
@OptIn(markerClass = UnstableApi.class)
public class TvActivity extends FragmentActivity implements TextureView.SurfaceTextureListener {

    private static final String TAG         = "PipsilyTV";
    private static final String APP_URL     = "https://morpheus45.github.io/VOD/";
    // Version réelle de l'APK (suivie sur versionCode du build.gradle)
    private static final String APK_VERSION = String.valueOf(BuildConfig.VERSION_CODE);
    private static final int VOICE_REQUEST_CODE = 4711;

    /** Moteur vocal hors-ligne (Vosk), instancié à la demande sur les appareils sans moteur système. */
    private VoskVoice voskVoice;

    // Référence faible vers l'instance active (pour reportProgress depuis PlayerActivity)
    static WeakReference<TvActivity> sInstance;

    // Garde anti-boucle : renderer mort en boucle (OOM) → ne pas recréer indéfiniment.
    private static long sLastRecreate  = 0;
    private static int  sRecreateCount = 0;

    WebView webView;

    // ── Aperçu vidéo "in-tile" (preview live ExoPlayer superposé au WebView) ──
    // TextureView et non SurfaceView : la SurfaceView (v30) rendait la vidéo
    // derrière la fenêtre (hole-punch) sur certaines TV → son sans image.
    private static OkHttpClient previewOkClient;
    private FrameLayout rootLayout;
    private TextureView previewTexture;
    private ExoPlayer   previewPlayer;
    private Surface     previewSurface;
    private String      previewPendingUrl = null;
    private String      previewCurrentUrl = null;

    // ── Téléchargement APK ──────────────────────────────────────────────
    private long             apkDownloadId = -1;
    private BroadcastReceiver apkReceiver  = null;
    // Suivi de progression du téléchargement APK
    private final android.os.Handler apkPollHandler =
        new android.os.Handler(android.os.Looper.getMainLooper());
    private Runnable apkPollRunnable = null;
    private long apkLastBytes      = -1;
    private long apkLastProgressTs = 0;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Ménage AVANT setContentView : la WebView est inflatée par le layout et
        // verrouille ses fichiers dès sa création. Cette purge n'existait que dans
        // MainActivity, et y était privée — le téléviseur ne l'a jamais eue.
        Menage.purgerCachesVolumineux(this);
        Menage.nettoyerResidusMaj(this);

        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE |
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_FULLSCREEN |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );

        setContentView(R.layout.activity_tv);
        webView    = findViewById(R.id.tvWebView);
        rootLayout = findViewById(R.id.rootLayout);
        sInstance = new WeakReference<>(this);

        configureWebView();

        // Permission micro pour la recherche vocale (WebView Web Speech)
        if (android.os.Build.VERSION.SDK_INT >= 23 &&
            checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            try { requestPermissions(new String[]{ android.Manifest.permission.RECORD_AUDIO }, 77); }
            catch (Exception ignored) {}
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            // Vider le cache WebView au premier lancement de cette version
            android.content.SharedPreferences prefs =
                getSharedPreferences("pipsily_prefs", MODE_PRIVATE);
            String lastVer = prefs.getString("apk_version", "");
            if (!APK_VERSION.equals(lastVer)) {
                webView.clearCache(true);
                webView.clearHistory();
                prefs.edit().putString("apk_version", APK_VERSION).apply();
            }
            webView.loadUrl(APP_URL);
        }
        // Le WebView charge deja : le VPN demarre a cote, sans rien bloquer.
        startVpnWatch();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        // LOAD_NO_CACHE : le WebView n'utilise PAS le service worker → sans ça il
        // gardait l'ancien HTML/JS en cache HTTP et les MAJ web n'arrivaient JAMAIS
        // sur la TV (sauf changement de version APK). En no-cache, chaque lancement
        // charge la dernière version en ligne. (Les catalogues JSON sont de toute
        // façon re-téléchargés ; le HTML/JS est léger.)
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);

        // ── CRITIQUE : autoriser les flux HTTP depuis une page HTTPS ──
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setLoadWithOverviewMode(true);
        ws.setUseWideViewPort(true);

        // User-Agent TV — contient "AndroidTV" pour que isTV=true dans le JS,
        // + le modèle de l'appareil (ex "Freebox Player POP") pour que le routage
        // web puisse choisir une interface par défaut selon la TV (Freebox → Cosmos).
        String ua = ws.getUserAgentString().replace("Mobile", "TV");
        String model = (Build.MODEL != null ? Build.MODEL : "").replace(" ", "_");
        ws.setUserAgentString(ua + " AndroidTV PIPSILY/5.0 Model/" + model);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new TvBridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (isVideoUrl(url)) { openVideoIntent(url); return true; }
                if (url.startsWith("https://morpheus45.github.io")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
                catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                // Injecter les flags natifs TV + focus D-pad sur premier élément
                view.evaluateJavascript(
                    "window.PIPSILY_NATIVE='android_tv';" +
                    "window.PIPSIFLIX_NATIVE='android_tv';" +   // compat legacy
                    "document.querySelector('.nav-btn')?.focus();", null);
            }

            // ── Échec de chargement de la page principale ─────────────────
            //   Sans ce handler, une panne réseau ou TLS donnait un écran
            //   BLANC muet : ni message d'erreur, ni écran de connexion.
            @Override
            @RequiresApi(23)
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (!request.isForMainFrame()) return;   // ignorer images / CDN
                Log.e(TAG, "Erreur page : " + error.getErrorCode() + " " + error.getDescription());
                showLoadError(view, "Connexion impossible",
                    "Code " + error.getErrorCode() + " — " + error.getDescription()
                  + "<br>Nouvel essai automatique dans quelques secondes…");
                // Au demarrage de la box, PIPSILY (launcher) part souvent avant
                // que le reseau soit pret : on reessaie seul, 5 min au plus.
                if (loadRetries++ < 60) view.postDelayed(() -> view.loadUrl(APP_URL), 5000);
            }

            // ── Certificat TLS refusé ────────────────────────────────────
            //   Cas classique en voiture : sans pile RTC, l'horloge repart à
            //   zéro à chaque coupure et le certificat paraît hors validité.
            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();   // jamais proceed() : ce serait accepter un MITM
                String failUrl = error.getUrl();
                Log.e(TAG, "Erreur SSL (" + error.getPrimaryError() + ") : " + failUrl);
                // N'écraser l'app QUE si c'est la page principale (même origine) qui échoue.
                if (failUrl != null && failUrl.startsWith(APP_URL)) {
                    showLoadError(view, "Certificat refusé",
                        "Vérifiez la DATE et l'HEURE de l'appareil : une horloge fausse fait "
                      + "échouer la vérification du certificat (code " + error.getPrimaryError() + ").");
                }
            }

            // ── Processus de rendu mort (OOM sur appareil 2 Go) ───────────
            //   Sans « return true », Android tue TOUT le process de l'app.
            @Override
            @RequiresApi(26)
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Log.e(TAG, "Renderer mort (crash=" + detail.didCrash() + ")");
                try {
                    android.view.ViewGroup p = (android.view.ViewGroup) view.getParent();
                    if (p != null) p.removeView(view);
                    view.destroy();
                } catch (Exception ignored) {}
                // Anti-boucle : plusieurs morts rapprochées → arrêt propre au lieu de boucler.
                long now = System.currentTimeMillis();
                sRecreateCount = (now - sLastRecreate < 15000) ? sRecreateCount + 1 : 0;
                sLastRecreate = now;
                if (sRecreateCount >= 2) {
                    Log.e(TAG, "Boucle de crash renderer — arrêt propre");
                    Toast.makeText(getApplicationContext(),
                        "Mémoire insuffisante — relancez l'application", Toast.LENGTH_LONG).show();
                    finish();
                } else {
                    recreate();
                }
                return true;   // true = géré, ne pas tuer l'application
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            private View customView;

            @Override
            public void onShowCustomView(View view, CustomViewCallback cb) {
                // Par-dessus la WebView, sans la remplacer : setContentView la
                // détruisait et la sortie du plein écran rendait une page blanche.
                customView = view;
                addContentView(view, new android.view.ViewGroup.LayoutParams(-1, -1));
            }

            @Override
            public void onHideCustomView() {
                if (customView == null) return;
                ((android.view.ViewGroup) customView.getParent()).removeView(customView);
                customView = null;
            }

            // Autorise le micro demandé par le WebView (recherche vocale Web Speech).
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                runOnUiThread(() -> {
                    try {
                        for (String res : request.getResources()) {
                            if (android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                                request.grant(new String[]{ android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE });
                                return;
                            }
                        }
                        request.deny();
                    } catch (Exception e) { request.deny(); }
                });
            }
        });
    }

    void openVideoIntent(String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(Uri.parse(url), "video/*");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (i.resolveActivity(getPackageManager()) == null) {
                fallbackToWebPlayer(); return;
            }
            Intent chooser = Intent.createChooser(i, "Lire avec…");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(chooser);
        } catch (Exception e) {
            fallbackToWebPlayer();
        }
    }

    private void fallbackToWebPlayer() {
        runOnUiThread(() -> {
            try {
                if (webView != null) webView.loadUrl(APP_URL + "player.html");
            } catch (Exception ignored) {}
        });
    }

    private boolean isVideoUrl(String url) {
        if (url == null) return false;
        String lo = url.toLowerCase();
        return lo.contains("goldenlink.live/") ||
               lo.endsWith(".mkv") || lo.endsWith(".mp4") ||
               lo.endsWith(".avi") || lo.endsWith(".m3u8") || lo.endsWith(".ts") ||
               lo.contains("/movie/") || lo.contains("/series/") ||
               lo.contains("/live/");
    }

    // ── Téléchargement APK via DownloadManager ──────────────────────────
    /** Télécharge l'APK en arrière-plan puis lance l'installeur système. */
    void startApkDownload(String apkUrl) {
        runOnUiThread(() -> {
            try {
                // Nettoyage d'un éventuel téléchargement précédent (cas "Relancer")
                unregisterApkReceiver();
                stopApkProgressPoll();
                DownloadManager dmPrev = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (apkDownloadId > 0) { try { dmPrev.remove(apkDownloadId); } catch (Exception ignored) {} }

                // Destination : stockage externe app-privé (pas besoin de permission Android 10+)
                File dir  = getExternalFilesDir(null);
                if (dir == null) dir = getCacheDir();   // fallback interne
                final File dest = new File(dir, "PIPSILY_update.apk");
                if (dest.exists()) dest.delete();

                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(apkUrl));
                req.setTitle("PIPSILY — Mise à jour");
                req.setDescription("Téléchargement en cours…");
                req.setDestinationUri(Uri.fromFile(dest));
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
                req.setMimeType("application/vnd.android.package-archive");

                final DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                apkDownloadId = dm.enqueue(req);
                // Range l'identifiant : il servira a retirer l'entree du
                // gestionnaire de telechargements au prochain lancement, la mise a
                // jour redemarrant forcement l'application.
                Menage.memoriserTelechargement(this, apkDownloadId);

                Toast.makeText(TvActivity.this, "📥 Téléchargement en cours…", Toast.LENGTH_SHORT).show();
                jsApkProgress(0);
                startApkProgressPoll(dm);

                // Receiver : lancer l'installation dès que le DL est terminé
                apkReceiver = new BroadcastReceiver() {
                    @Override public void onReceive(Context ctx, Intent intent) {
                        long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                        if (id != apkDownloadId) return;
                        unregisterApkReceiver();
                        stopApkProgressPoll();
                        // Vérifier que le téléchargement a réellement réussi
                        boolean ok = false;
                        try {
                            android.database.Cursor c = dm.query(
                                new DownloadManager.Query().setFilterById(id));
                            if (c != null) {
                                if (c.moveToFirst()) {
                                    int st = c.getInt(c.getColumnIndexOrThrow(
                                        DownloadManager.COLUMN_STATUS));
                                    ok = (st == DownloadManager.STATUS_SUCCESSFUL);
                                }
                                c.close();
                            }
                        } catch (Exception ignored) {}
                        if (ok) {
                            jsApkProgress(100);
                            installDownloadedApk(dest);
                        } else {
                            jsApkFailed("téléchargement interrompu");
                            Toast.makeText(TvActivity.this,
                                "❌ Échec du téléchargement — réessayez", Toast.LENGTH_LONG).show();
                        }
                    }
                };
                IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
                if (Build.VERSION.SDK_INT >= 26) {
                    registerReceiver(apkReceiver, filter, 2 /* RECEIVER_EXPORTED */);
                } else {
                    registerReceiver(apkReceiver, filter);
                }
            } catch (Exception e) {
                Log.e(TAG, "startApkDownload", e);
                jsApkFailed(e.getMessage());
                Toast.makeText(TvActivity.this,
                    "Erreur téléchargement : " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
    }

    // ── Suivi de progression : poll DownloadManager → callback JS ──────────
    private void startApkProgressPoll(final DownloadManager dm) {
        stopApkProgressPoll();
        apkLastBytes      = -1;
        apkLastProgressTs = System.currentTimeMillis();
        apkPollRunnable = new Runnable() {
            @Override public void run() {
                int status = -1, pct = 0; long soFar = 0, total = -1;
                try {
                    android.database.Cursor c = dm.query(
                        new DownloadManager.Query().setFilterById(apkDownloadId));
                    if (c != null) {
                        if (c.moveToFirst()) {
                            status = c.getInt(c.getColumnIndexOrThrow(
                                DownloadManager.COLUMN_STATUS));
                            soFar  = c.getLong(c.getColumnIndexOrThrow(
                                DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                            total  = c.getLong(c.getColumnIndexOrThrow(
                                DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                        }
                        c.close();
                    }
                } catch (Exception ignored) {}

                if (total > 0) pct = (int) (soFar * 100L / total);
                if (pct < 0) pct = 0; if (pct > 99) pct = 99;

                if (status == DownloadManager.STATUS_FAILED) {
                    jsApkFailed("téléchargement interrompu");
                    return;   // arrêt du poll (le receiver fera aussi son office)
                }
                if (status == DownloadManager.STATUS_SUCCESSFUL) {
                    jsApkProgress(100);
                    return;   // le receiver lance l'installation
                }

                jsApkProgress(pct);

                // Détection de blocage : aucune progression pendant 30 s
                long now = System.currentTimeMillis();
                if (soFar != apkLastBytes) { apkLastBytes = soFar; apkLastProgressTs = now; }
                else if (now - apkLastProgressTs > 30000) {
                    jsApkFailed("bloqué — appuyez sur Relancer");
                    return;
                }
                apkPollHandler.postDelayed(this, 800);
            }
        };
        apkPollHandler.postDelayed(apkPollRunnable, 800);
    }

    private void stopApkProgressPoll() {
        if (apkPollRunnable != null) apkPollHandler.removeCallbacks(apkPollRunnable);
        apkPollRunnable = null;
    }

    private void jsApkProgress(final int pct) {
        if (webView == null) return;
        webView.post(() -> webView.evaluateJavascript(
            "if(window.onApkDownloadProgress)window.onApkDownloadProgress(" + pct + ");" +
            "if(window._onDownloadProgress)window._onDownloadProgress(" + pct + ");", null));
    }

    private void jsApkFailed(final String reason) {
        stopApkProgressPoll();
        if (webView == null) return;
        final String r = (reason == null ? "" : reason)
            .replace("\\", "\\\\").replace("'", "\\'");
        webView.post(() -> webView.evaluateJavascript(
            "if(window.onApkDownloadFailed)window.onApkDownloadFailed('" + r + "');", null));
    }

    private void installDownloadedApk(File apkFile) {
        runOnUiThread(() -> {
            try {
                if (!apkFile.exists()) {
                    Toast.makeText(this, "Fichier APK introuvable", Toast.LENGTH_LONG).show();
                    return;
                }
                // Android 8+ : vérifier la permission "Installer des applis inconnues"
                // (sinon l'installeur échoue silencieusement — cause classique sur TV)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (!getPackageManager().canRequestPackageInstalls()) {
                        Uri settingsUri = Uri.parse("package:" + getPackageName());
                        Intent allow = new Intent(
                            android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, settingsUri);
                        allow.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(allow);
                        Toast.makeText(this,
                            "Activez \"Installer des applis inconnues\" puis relancez la mise à jour.",
                            Toast.LENGTH_LONG).show();
                        return;
                    }
                }
                Uri uri = FileProvider.getUriForFile(this, BuildConfig.APPLICATION_ID + ".provider", apkFile);
                Intent install = new Intent(Intent.ACTION_INSTALL_PACKAGE);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(install);
            } catch (Exception e) {
                Log.e(TAG, "installDownloadedApk", e);
                Toast.makeText(this,
                    "Erreur installation : " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
    }

    private void unregisterApkReceiver() {
        if (apkReceiver != null) {
            try { unregisterReceiver(apkReceiver); } catch (Exception ignored) {}
            apkReceiver = null;
        }
    }

    // Vrai uniquement entre onResume et onPause. Le WebView continue d'exécuter
    // ses minuteurs JS derrière PlayerActivity : sans ce verrou, un timer JS armé
    // avant le lancement pouvait rappeler startLivePreview() APRÈS onPause →
    // l'aperçu tournait en audio derrière la chaîne (2 sons superposés).
    private volatile boolean previewForeground = false;

    @Override
    protected void onResume() {
        super.onResume();
        previewForeground = true;
    }

    @Override
    protected void onPause() {
        super.onPause();
        previewForeground = false;
        stopLivePreview();
    }

    /**
     * Affiche un écran d'erreur LISIBLE dans le WebView au lieu d'une page
     * blanche. Sans ça, tout échec de chargement était silencieux.
     */
    private int loadRetries = 0;

    private void showLoadError(WebView view, String title, String detail) {
        String html =
            "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
          + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;"
          + "justify-content:center;background:#05080f;color:#eef4ff;text-align:center;"
          + "font-family:sans-serif;padding:24px}h2{margin:0 0 12px;font-size:22px}"
          + "p{color:#9ab;line-height:1.6;max-width:520px;margin:0 auto}"
          + "code{color:#82b4ff;font-size:13px;word-break:break-all}"
          + "a{display:inline-block;margin-top:20px;padding:12px 28px;border-radius:999px;"
          + "background:linear-gradient(135deg,#7B5FE8,#38A8E8);color:#fff;font-weight:700;"
          + "text-decoration:none}</style></head><body><div><h2>" + title + "</h2>"
          + "<p>" + detail + "</p><p><code>" + APP_URL + "</code></p>"
          + "<a href='" + APP_URL + "'>Réessayer</a></div></body></html>";
        view.loadDataWithBaseURL(APP_URL, html, "text/html", "UTF-8", null);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        unregisterApkReceiver();
        vpnHealth.removeCallbacks(vpnHealthTick);
        // Le filet de securite n'etait PAS retire : apres un recreate() sur
        // renderer mort — frequent sur les box a 2 Go — l'ancien minuteur tirait
        // quand meme trois minutes plus tard et appelait demarrerVpn() sur une
        // activite detruite. Le Handler etant un champ d'instance, le
        // removeCallbacks de la nouvelle instance ne pouvait pas l'atteindre.
        vpnHealth.removeCallbacks(vpnSecours);
        stopApkProgressPoll();
        sInstance = null;
        if (previewPlayer != null) { previewPlayer.release(); previewPlayer = null; }
        if (previewSurface != null) { previewSurface.release(); previewSurface = null; }
    }

    // ══════════════════════════════════════════════════════════════════════
    //  Aperçu vidéo "in-tile" — TextureView ExoPlayer superposé au WebView
    //  (la TextureView se compose DANS la fenêtre : toujours visible au-dessus
    //  du WebView, contrairement à SurfaceView qui passait derrière — v30)
    // ══════════════════════════════════════════════════════════════════════

    private OkHttpDataSource.Factory buildPreviewDsFactory() {
        if (previewOkClient == null) {
            previewOkClient = new OkHttpClient.Builder()
                    .connectTimeout(8, TimeUnit.SECONDS)
                    .readTimeout(15, TimeUnit.SECONDS)
                    .followRedirects(true)
                    .followSslRedirects(true)
                    .build();
        }
        return new OkHttpDataSource.Factory(previewOkClient)
                .setUserAgent("okhttp/4.11.0")
                .setDefaultRequestProperties(
                    java.util.Collections.singletonMap("Accept", "*/*")
                );
    }

    private void ensurePreviewPlayer() {
        if (previewPlayer != null) return;
        // Plafonner à 720p : léger pour une vignette, mais SANS forcer le SD —
        // beaucoup de rendus SD IPTV sont morts, ce qui laissait l'aperçu vide.
        // (exceedVideoConstraintsIfNecessary reste true → si aucune piste ≤720p,
        //  ExoPlayer prend la plus proche au lieu de ne rien afficher.)
        DefaultTrackSelector ts = new DefaultTrackSelector(this);
        ts.setParameters(ts.buildUponParameters().setMaxVideoSize(1280, 720));
        // Buffer élargi : absorbe le jitter réseau des flux IPTV live
        DefaultLoadControl lc = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(20000, 60000, 1500, 5000)
                .build();
        previewPlayer = new ExoPlayer.Builder(this)
                .setTrackSelector(ts)
                .setLoadControl(lc)
                .build();
        previewPlayer.addListener(new Player.Listener() {
            @Override
            public void onRenderedFirstFrame() {
                // La vidéo est prête : révéler la surface (le poster reste visible jusque-là)
                if (previewTexture != null) previewTexture.setAlpha(1f);
            }
            @Override
            public void onPlayerError(PlaybackException error) {
                // Flux KO : masquer l'aperçu et prévenir le JS, qui essaiera
                // la qualité suivante du groupe (les flux SD IPTV sont souvent morts)
                Log.w(TAG, "Preview error: " + error.errorCode);
                stopLivePreview();
                if (webView != null) {
                    webView.evaluateJavascript(
                        "if(typeof window.onLivePreviewError==='function')window.onLivePreviewError();",
                        null);
                }
            }
        });
        if (previewSurface != null) previewPlayer.setVideoSurface(previewSurface);
    }

    private void ensurePreviewTexture() {
        if (previewTexture != null) return;
        previewTexture = new TextureView(this);
        previewTexture.setSurfaceTextureListener(this);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(1, 1);
        lp.gravity = Gravity.NO_GRAVITY;
        previewTexture.setLayoutParams(lp);
        previewTexture.setElevation(500f);
        // Invisible (alpha 0) tant que la 1ère frame n'est pas rendue — évite la vignette noire
        previewTexture.setAlpha(0f);
        previewTexture.setVisibility(View.GONE);
        rootLayout.addView(previewTexture);
    }

    private void playPreviewUrl(String url) {
        ensurePreviewPlayer();
        MediaSource source = new HlsMediaSource.Factory(buildPreviewDsFactory())
                .createMediaSource(MediaItem.fromUri(url));
        previewPlayer.stop();
        previewPlayer.clearMediaItems();
        previewPlayer.setMediaSource(source);
        previewPlayer.setPlayWhenReady(true);
        previewPlayer.prepare();
    }

    /** Appelé depuis app.js — démarre l'aperçu live dans la vignette focalisée. x,y,w,h en pixels physiques. */
    public void startLivePreview(String url, int x, int y, int w, int h) {
        if (url == null || url.isEmpty() || w <= 0 || h <= 0) return;
        // Activité en pause (PlayerActivity devant) → refuser : sinon l'aperçu
        // démarre en arrière-plan et son audio se superpose à la chaîne.
        if (!previewForeground) return;
        ensurePreviewPlayer();
        ensurePreviewTexture();

        String finalUrl = url.startsWith("https://") ? url.replaceFirst("^https://", "http://") : url;

        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) previewTexture.getLayoutParams();
        lp.width      = w;
        lp.height     = h;
        lp.leftMargin = x;
        lp.topMargin  = y;
        lp.gravity    = Gravity.NO_GRAVITY;
        previewTexture.setLayoutParams(lp);
        previewTexture.setVisibility(View.VISIBLE);
        previewTexture.bringToFront();

        // Même URL déjà en cours → simple repositionnement, ne pas redémarrer le flux
        if (finalUrl.equals(previewCurrentUrl)) return;
        previewCurrentUrl = finalUrl;
        previewTexture.setAlpha(0f); // masqué jusqu'à la 1ère frame du nouveau flux

        if (previewSurface != null) {
            previewPendingUrl = null;
            playPreviewUrl(finalUrl);
        } else {
            previewPendingUrl = finalUrl;
        }
    }

    /** Appelé depuis app.js — arrête l'aperçu live et masque la surface. */
    public void stopLivePreview() {
        previewPendingUrl = null;
        previewCurrentUrl = null;
        if (previewPlayer != null) {
            previewPlayer.stop();
            previewPlayer.clearMediaItems();
        }
        if (previewTexture != null) {
            previewTexture.setAlpha(0f);
            previewTexture.setVisibility(View.GONE);
        }
        // Le fournisseur IPTV n'autorise qu'UNE connexion simultanee. Sans
        // eviction, OkHttp gardait les sockets de l'apercu actives jusqu'a cinq
        // minutes : parcourir dix tuiles de la grille laissait dix connexions
        // vivantes, puis PlayerActivity en ouvrait une onzieme et le fournisseur
        // renvoyait 403. PlayerActivity.onDestroy fait deja exactement ca, et
        // son commentaire decrit le meme symptome — l'apercu avait ete oublie.
        // Sur un thread de fond : evictAll() peut fermer des sockets.
        if (previewOkClient != null) {
            final OkHttpClient c = previewOkClient;
            new Thread(() -> {
                try { c.dispatcher().cancelAll(); } catch (Throwable ignored) {}
                try { c.connectionPool().evictAll(); } catch (Throwable ignored) {}
            }).start();
        }
    }

    // ── TextureView.SurfaceTextureListener ──────────────────────────────────
    @Override
    public void onSurfaceTextureAvailable(SurfaceTexture surface, int width, int height) {
        previewSurface = new Surface(surface);
        if (previewPlayer != null) previewPlayer.setVideoSurface(previewSurface);
        if (previewPendingUrl != null) {
            String url = previewPendingUrl;
            previewPendingUrl = null;
            playPreviewUrl(url);
        }
    }

    @Override
    public void onSurfaceTextureSizeChanged(SurfaceTexture surface, int width, int height) {}

    @Override
    public boolean onSurfaceTextureDestroyed(SurfaceTexture surface) {
        if (previewPlayer != null) previewPlayer.clearVideoSurface();
        if (previewSurface != null) {
            previewSurface.release();
            previewSurface = null;
        }
        return true;
    }

    @Override
    public void onSurfaceTextureUpdated(SurfaceTexture surface) {}

    /**
     * Appelé par PlayerActivity.onDestroy() pour remonter la progression au WebView TV.
     * Injecte window.onAndroidPlayerClosed(url, posMs, durMs) dans le JavaScript.
     */
    static void reportProgress(final String url, final long posMs, final long durMs) {
        if (sInstance == null) return;
        TvActivity tv = sInstance.get();
        if (tv == null || tv.webView == null) return;
        final String safeUrl = url.replace("\\", "\\\\").replace("'", "\\'");
        tv.runOnUiThread(() -> {
            if (tv.webView != null) {
                String js = "if(typeof window.onAndroidPlayerClosed==='function')" +
                            "window.onAndroidPlayerClosed('" + safeUrl + "'," + posMs + "," + durMs + ");";
                tv.webView.evaluateJavascript(js, null);
                Log.d(TAG, "Progress reported: " + Math.round(posMs * 100.0 / durMs) + "% url=" + url);
            }
        });
    }

    // ── Télécommande ─────────────────────────────────────────────────────
    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                webView.evaluateJavascript(
                    "var v=document.querySelector('video');if(v)v.paused?v.play():v.pause();", null);
                return true;
            case KeyEvent.KEYCODE_MEDIA_NEXT:
            case KeyEvent.KEYCODE_CHANNEL_UP:
                webView.evaluateJavascript("if(typeof goNext==='function')goNext();", null);
                return true;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
                webView.evaluateJavascript("if(typeof goPrev==='function')goPrev();", null);
                return true;
            case KeyEvent.KEYCODE_SEARCH:
            case 231:   // KEYCODE_VOICE_ASSIST
            case 219:   // KEYCODE_ASSIST (bouton micro de la télécommande)
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('tv_voice'));", null);
                return true;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
                return false;
        }
        return super.onKeyDown(keyCode, event);
    }

    // ── Reconnaissance vocale (recherche par la voix, télécommande Freebox) ──
    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_TV_VPN_CONSENT) {
            com.pipsiflix.app.vpn.VpnManager m = com.pipsiflix.app.MainActivity.vpn();
            if (resultCode == RESULT_OK && m != null) new Thread(() -> connectVpn(m)).start();
            else Log.i(TAG, "Consentement VPN refuse — la TV continue sans VPN");
            return;
        }
        if (requestCode == VOICE_REQUEST_CODE) {
            String text = null;
            if (resultCode == RESULT_OK && data != null) {
                ArrayList<String> res = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                if (res != null && !res.isEmpty()) text = res.get(0);
            }
            final String t = (text == null) ? null
                : text.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ");
            if (webView != null) {
                final String js = (t == null)
                    ? "if(window.onVoiceResult)window.onVoiceResult(null);"
                    : "if(window.onVoiceResult)window.onVoiceResult('" + t + "');";
                webView.post(() -> webView.evaluateJavascript(js, null));
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView == null) { super.onBackPressed(); return; }
        // Router le Retour vers l'interface web (Cosmos gère sa navigation interne).
        // 'HANDLED' = géré côté JS ; sinon repli historique WebView ; à la racine on
        // met l'app en arrière-plan (moveTaskToBack) au lieu de la fermer brutalement.
        webView.evaluateJavascript(
            "(function(){try{if(window.cosmosOnBack)return String(window.cosmosOnBack());}catch(e){}return 'NATIVE';})()",
            result -> {
                String r = result == null ? "" : result.replace("\"", "");
                if ("HANDLED".equals(r)) return;
                if (webView.canGoBack()) { webView.goBack(); return; }
                moveTaskToBack(true);
            });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        webView.saveState(out);
    }

    // ══════════════════════════════════════════════════════════════════════
    //  Étagère d'applications (launcher) — liste + lance les apps installées
    // ══════════════════════════════════════════════════════════════════════
    /** JSON [{label,pkg,img,banner}] des apps lançables installées sur la TV. */
    private String listInstalledApps() {
        android.content.pm.PackageManager pm = getPackageManager();
        java.util.LinkedHashMap<String, org.json.JSONObject> map = new java.util.LinkedHashMap<>();
        collectLaunchApps(pm, Intent.CATEGORY_LEANBACK_LAUNCHER, map); // apps TV d'abord (bannières 16:9)
        collectLaunchApps(pm, Intent.CATEGORY_LAUNCHER, map);          // + apps standard (ex : Play Store)
        org.json.JSONArray arr = new org.json.JSONArray();
        for (org.json.JSONObject o : map.values()) arr.put(o);
        return arr.toString();
    }

    private void collectLaunchApps(android.content.pm.PackageManager pm, String category,
                                   java.util.LinkedHashMap<String, org.json.JSONObject> out) {
        Intent it = new Intent(Intent.ACTION_MAIN);
        it.addCategory(category);
        for (android.content.pm.ResolveInfo ri : pm.queryIntentActivities(it, 0)) {
            String pkg = ri.activityInfo.packageName;
            if (pkg == null || pkg.equals(getPackageName()) || out.containsKey(pkg)) continue;
            try {
                org.json.JSONObject o = new org.json.JSONObject();
                o.put("pkg", pkg);
                o.put("label", ri.loadLabel(pm).toString());
                o.put("img", drawableToB64(ri.loadIcon(pm), 96, 96));
                String banner = "";
                try {
                    android.graphics.drawable.Drawable bd = pm.getApplicationBanner(pkg);
                    if (bd != null) banner = drawableToB64(bd, 320, 180);
                } catch (Exception ignored) {}
                o.put("banner", banner);
                out.put(pkg, o);
            } catch (Exception ignored) {}
        }
    }

    private String drawableToB64(android.graphics.drawable.Drawable d, int w, int h) {
        if (d == null) return "";
        try {
            android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap(
                w, h, android.graphics.Bitmap.Config.ARGB_8888);
            android.graphics.Canvas c = new android.graphics.Canvas(bmp);
            d.setBounds(0, 0, w, h);
            d.draw(c);
            java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
            bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, baos);
            bmp.recycle();
            return "data:image/png;base64," + android.util.Base64.encodeToString(
                baos.toByteArray(), android.util.Base64.NO_WRAP);
        } catch (Exception e) { return ""; }
    }

    // ══════════════════════════════════════════════════════════════════════
    //  Bridge TV
    // ══════════════════════════════════════════════════════════════════════
    /** Exécute du JS dans la WebView (thread-safe). */
    private void runJs(String js) {
        if (webView != null) webView.post(() -> webView.evaluateJavascript(js, null));
    }

    /** Échappe une chaîne pour insertion dans un littéral JS entre apostrophes. */
    static String jsEsc(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("'", "\\'")
                .replace("\n", " ").replace("\r", " ");
    }

    class TvBridge {

        /** Lecteur natif ExoPlayer — appelé par app.js PipPlayer */
        @JavascriptInterface
        public void openPlayer(String url, String title, String subtitle,
                               String episodesJson, int epIndex) {
            openPlayerAt(url, title, subtitle, episodesJson, epIndex, 0L);
        }

        /** Lecteur natif avec reprise à une position donnée (en ms) */
        @JavascriptInterface
        public void openPlayerAt(String url, String title, String subtitle,
                                 String episodesJson, int epIndex, long startPositionMs) {
            runOnUiThread(() -> {
                Intent i = new Intent(TvActivity.this, PlayerActivity.class);
                i.putExtra("url",             url);
                i.putExtra("title",           title);
                i.putExtra("subtitle",        subtitle);
                i.putExtra("episodes",        episodesJson);
                i.putExtra("epIndex",         epIndex);
                i.putExtra("startPositionMs", startPositionMs);
                startActivity(i);
            });
        }

        @JavascriptInterface
        public void openInVlc(String url, String title, boolean isLive) {
            // Redirigé vers ExoPlayer natif (plus fiable que VLC externe)
            runOnUiThread(() -> {
                Intent i = new Intent(TvActivity.this, PlayerActivity.class);
                i.putExtra("url",   url);
                i.putExtra("title", title);
                startActivity(i);
            });
        }

        @JavascriptInterface
        public void openVideo(String url, String title) {
            runOnUiThread(() -> {
                Intent i = new Intent(TvActivity.this, PlayerActivity.class);
                i.putExtra("url",   url);
                i.putExtra("title", title);
                startActivity(i);
            });
        }

        /** Téléchargement direct + installation sans navigateur */
        @JavascriptInterface
        public void downloadAndInstall(String apkUrl) {
            startApkDownload(apkUrl);
        }

        @JavascriptInterface
        public void openDownloadUrl(String url) { startApkDownload(url); }

        @JavascriptInterface
        public void clearCache() {
            runOnUiThread(() -> {
                webView.clearCache(true);
                webView.clearHistory();
                webView.loadUrl(APP_URL);
            });
        }

        @JavascriptInterface
        public String getApkVersion() { return APK_VERSION; }

        /**
         * Ouvre les reglages Android du systeme.
         *
         * PIPSILY se declare ecran d'accueil sur Android TV (category.HOME).
         * Sur un appareil ou elle est le lanceur par defaut — constate sur un
         * Freebox Player POP — il n'existe alors AUCUN moyen d'atteindre les
         * reglages : pas de bouton Accueil qui ramene ailleurs, pas de barre
         * systeme. L'utilisateur ne peut meme plus se connecter au Wi-Fi.
         *
         * @param section "wifi" pour aller droit au reseau, sinon les reglages
         *                generaux.
         */
        @JavascriptInterface
        public void openAndroidSettings(String section) {
            final String action = "wifi".equalsIgnoreCase(section)
                ? android.provider.Settings.ACTION_WIFI_SETTINGS
                : android.provider.Settings.ACTION_SETTINGS;
            runOnUiThread(() -> {
                try {
                    startActivity(new android.content.Intent(action)
                        .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
                } catch (Throwable t) {
                    // Certains constructeurs n'exposent pas l'ecran demande :
                    // on retombe sur les reglages generaux plutot que de ne
                    // rien faire du tout.
                    try {
                        startActivity(new android.content.Intent(
                            android.provider.Settings.ACTION_SETTINGS)
                            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK));
                    } catch (Throwable t2) {
                        Log.w(TAG, "Reglages Android inaccessibles : " + t2);
                    }
                }
            });
        }

        /**
         * Ouvre l'ecran natif du VPN (choix du serveur, activation/desactivation).
         *
         * Cette methode n'existait que dans le pont de MainActivity, donc
         * uniquement sur le chemin telephone. Sur TV, Cosmos n'avait AUCUN moyen
         * d'atteindre ce reglage : le VPN se remontait a chaque lancement sans
         * que l'utilisateur puisse l'arreter.
         */
        @JavascriptInterface
        public void openVpn() {
            runOnUiThread(() -> {
                try {
                    startActivity(new android.content.Intent(
                        TvActivity.this, com.pipsiflix.app.vpn.VpnActivity.class));
                } catch (Throwable t) { Log.w(TAG, "Ecran VPN indisponible : " + t); }
            });
        }

        /** Etat courant du VPN, pour l'afficher dans les reglages : "ETAT|libelle". */
        @JavascriptInterface
        public String getVpnState() {
            com.pipsiflix.app.vpn.VpnManager m = com.pipsiflix.app.MainActivity.vpn();
            if (m == null) return "OFF|";
            com.pipsiflix.app.vpn.VpnServer c = m.getCurrent();
            return m.getState().name() + "|" + (c != null ? c.label : "");
        }

        /**
         * Monte le tunnel maintenant. La page l'appelle une fois la session
         * établie, jamais avant : l'authentification ne doit pas traverser un
         * tunnel éventuellement mort, sinon elle reste pendante et l'écran de
         * connexion se fige sans le moindre message (voir le bloc VPN plus haut).
         * Sans effet si le VPN est désactivé par préférence, et sans effet à
         * partir du deuxième appel.
         */
        @JavascriptInterface
        public void connectVpnNow() {
            runOnUiThread(TvActivity.this::demarrerVpn);
        }

        /**
         * « Je suis encore sur l'écran de connexion, ne monte pas le tunnel. »
         * Appelé périodiquement par login.html. Voir repousserSecoursVpn().
         */
        @JavascriptInterface
        public void differerVpn() {
            runOnUiThread(TvActivity.this::repousserSecoursVpn);
        }

        @JavascriptInterface
        public String getDeviceType() { return "android_tv"; }

        /** Recherche vocale native (Android/Google) → window.onVoiceResult(texte). */
        @JavascriptInterface
        public void startVoiceSearch() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                        RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fr-FR");
                    intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Que cherchez-vous ?");
                    intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                    startActivityForResult(intent, VOICE_REQUEST_CODE);
                } catch (Exception e) {
                    if (webView != null) webView.post(() -> webView.evaluateJavascript(
                        "if(window.onVoiceResult)window.onVoiceResult(null);", null));
                    Toast.makeText(TvActivity.this,
                        "Recherche vocale indisponible sur cet appareil", Toast.LENGTH_SHORT).show();
                }
            });
        }

        /**
         * Quel moteur vocal utiliser côté web :
         *  - "web"  : un moteur système existe (Google/Android TV) → Web Speech (WebView), retour auto.
         *  - "vosk" : aucun moteur système (Fire TV) → reconnaissance hors-ligne Vosk embarquée.
         */
        @JavascriptInterface
        public String voiceEngine() {
            try {
                boolean hasIntent = !getPackageManager().queryIntentActivities(
                        new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH), 0).isEmpty();
                boolean hasService = android.speech.SpeechRecognizer.isRecognitionAvailable(TvActivity.this);
                return (hasIntent || hasService) ? "web" : "vosk";
            } catch (Exception e) {
                return "web";
            }
        }

        /** Démarre la reconnaissance hors-ligne Vosk (Fire TV). Résultats → window.onVoice*. */
        @JavascriptInterface
        public void startVoskVoice() {
            runOnUiThread(() -> {
                if (voskVoice == null) voskVoice = new VoskVoice(TvActivity.this);
                voskVoice.start(new VoskVoice.Cb() {
                    @Override public void onStatus(String m) {
                        runJs("if(window.onVoiceStatus)window.onVoiceStatus('" + jsEsc(m) + "');");
                    }
                    @Override public void onPartial(String t) {
                        runJs("if(window.onVoicePartial)window.onVoicePartial('" + jsEsc(t) + "');");
                    }
                    @Override public void onFinal(String t) {
                        runJs("if(window.onVoiceResult)window.onVoiceResult('" + jsEsc(t) + "');");
                    }
                    @Override public void onError(String m) {
                        runJs("if(window.onVoiceError)window.onVoiceError('" + jsEsc(m) + "');");
                    }
                });
            });
        }

        /** Arrête l'écoute Vosk (libère le micro). */
        @JavascriptInterface
        public void stopVoskVoice() {
            runOnUiThread(() -> { if (voskVoice != null) voskVoice.stop(); });
        }

        /** Étagère launcher : liste les apps installées (label, package, icône, bannière). */
        @JavascriptInterface
        public String getInstalledApps() {
            try { return TvActivity.this.listInstalledApps(); }
            catch (Exception e) { return "[]"; }
        }

        /** Étagère launcher : lance une app par son package (Leanback puis launcher standard). */
        @JavascriptInterface
        public void launchApp(String pkg) {
            if (pkg == null || pkg.isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    android.content.pm.PackageManager pm = getPackageManager();
                    Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
                    if (i == null) i = pm.getLaunchIntentForPackage(pkg);
                    if (i != null) { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); }
                    else Toast.makeText(TvActivity.this, "Impossible d'ouvrir cette application", Toast.LENGTH_SHORT).show();
                } catch (Exception ignored) {}
            });
        }

        /** Démarre l'aperçu vidéo dans la vignette focalisée (x,y,w,h en pixels physiques). */
        @JavascriptInterface
        public void startLivePreview(String url, int x, int y, int w, int h) {
            runOnUiThread(() -> TvActivity.this.startLivePreview(url, x, y, w, h));
        }

        /** Arrête l'aperçu vidéo dans la vignette. */
        @JavascriptInterface
        public void stopLivePreview() {
            runOnUiThread(TvActivity.this::stopLivePreview);
        }

        /**
         * Requête HTTP depuis Java (pas de CORS) — pour récupérer le synopsis Xtream.
         * Répond en appelant window[callbackFn](base64, ok) sur le thread UI.
         */
        @JavascriptInterface
        public void fetchUrlAsync(final String url, final String callbackFn) {
            new Thread(() -> {
                String b64 = null;
                try {
                    java.net.HttpURLConnection conn =
                        (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(5000);
                    conn.setReadTimeout(8000);
                    conn.setRequestProperty("User-Agent", "okhttp/4.11.0");
                    conn.setRequestProperty("Accept", "application/json");
                    conn.setInstanceFollowRedirects(true);
                    if(conn.getResponseCode() >= 200 && conn.getResponseCode() < 300){
                        java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
                        java.io.InputStream is = conn.getInputStream();
                        byte[] buf = new byte[4096]; int n;
                        while((n = is.read(buf)) != -1) baos.write(buf, 0, n);
                        is.close();
                        b64 = android.util.Base64.encodeToString(
                            baos.toByteArray(), android.util.Base64.NO_WRAP);
                    }
                    conn.disconnect();
                } catch(Exception ignored){}
                final String result = b64;
                runOnUiThread(() -> {
                    if(webView == null) return;
                    String js = result != null
                        ? "if(window['" + callbackFn + "'])window['" + callbackFn + "']('" + result + "',true);"
                        : "if(window['" + callbackFn + "'])window['" + callbackFn + "'](null,false);";
                    webView.evaluateJavascript(js, null);
                });
            }).start();
        }
    }

    // ══════════════════════════════════════════════════════════════════════
    //  VPN sur Android TV — montage et surveillance
    //
    //  Tout le cycle de vie du VPN vivait dans MainActivity, qui est le lanceur
    //  TÉLÉPHONE. Sur TV c'est TvActivity qui démarre (LEANBACK_LAUNCHER, HOME
    //  et BootReceiver) et elle ne touchait pas au VPN : le tunnel n'était
    //  jamais monté ni surveillé. Comme ConfigAugmenter ne route QUE notre
    //  paquet (per-app), un tunnel à moitié mort envoyait le flux vidéo dans un
    //  trou noir — coupure en pleine lecture, et rien ne la réparait, même en
    //  relançant PIPSILY.
    //
    //  Choix volontaire : ce démarrage est NON BLOQUANT. Le WebView est déjà en
    //  train de charger quand on arrive ici, et rien n'attend le VPN. Une
    //  panne de tunnel ne peut donc pas figer l'écran d'accueil de la TV.
    // ══════════════════════════════════════════════════════════════════════
    private static final int  REQ_TV_VPN_CONSENT = 8932;
    private static final long VPN_TICK_MS        = 5000L;
    private static final int  VPN_MAX_RETRIES    = 4;
    private int vpnRetries = 0;
    private final android.os.Handler vpnHealth =
        new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable vpnHealthTick = new Runnable() {
        @Override public void run() {
            com.pipsiflix.app.vpn.VpnManager m = com.pipsiflix.app.MainActivity.vpn();
            if (m != null) m.onHealthTick();
            vpnHealth.postDelayed(this, VPN_TICK_MS);
        }
    };

    // ══════════════════════════════════════════════════════════════════════
    //  Le tunnel ne monte plus AU LANCEMENT, mais APRES l'authentification.
    //
    //  Mesure du 19/09 sur le Player Freebox : tunnel actif, l'appel
    //  d'authentification vers Supabase ne repondait JAMAIS — ni succes ni
    //  erreur — et l'ecran restait sur « Connexion... » indefiniment ; tunnel
    //  coupe, la meme saisie repondait en trois secondes. Le tunnel WARP etait
    //  bride : la poignee de main reussissait encore mais les donnees ne
    //  passaient plus (« stopped hearing back after 15 seconds » en boucle).
    //
    //  Le piege etait circulaire : le bouton qui regenere le tunnel vit dans
    //  VpnActivity, atteinte depuis la barre de navigation, donc seulement une
    //  fois connecte. Tunnel mort => connexion impossible => reparation
    //  inatteignable. Differer le demarrage casse cette boucle.
    //
    //  Sans risque ici : le catalogue vient de GitHub Pages, et les seuls appels
    //  au fournisseur (URL de flux, get_series_info) supposent une session. Rien
    //  ne le contacte avant que le tunnel soit monte.
    //
    //  Filet : si personne ne signale d'authentification passe ce delai — page
    //  ancienne resservie par le cache hors-ligne, par exemple — on demarre quand
    //  meme, pour qu'une version depassee de la page ne laisse pas le trafic en
    //  clair.
    // ══════════════════════════════════════════════════════════════════════
    private static final long VPN_SECOURS_MS = 180_000L;
    private boolean vpnDemarre = false;
    private final Runnable vpnSecours = new Runnable() {
        @Override public void run() {
            Log.i(TAG, "VPN : aucune authentification signalée en "
                     + (VPN_SECOURS_MS / 1000) + " s — démarrage de secours");
            demarrerVpn();
        }
    };

    /** Le VPN est-il autorisé par les préférences locales et le drapeau distant ? */
    private boolean vpnAutorise() {
        try {
            com.pipsiflix.app.vpn.VpnPrefs prefs = com.pipsiflix.app.MainActivity.vpnPrefs();
            if (prefs == null) return false;
            boolean remoteEnabled = getSharedPreferences("pipsily_prefs", MODE_PRIVATE)
                .getBoolean("vpn_enabled_remote", true);
            return com.pipsiflix.app.vpn.VpnGate.shouldEnforce(
                prefs.isEnabled(), remoteEnabled, prefs.sessionOverride());
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * Repousse le filet de sécurité. L'écran de connexion l'appelle tant qu'il
     * est affiché.
     *
     * Sans ça, le filet se déclenchait PENDANT la saisie : taper une adresse et
     * un mot de passe à la télécommande prend facilement plus de trois minutes,
     * et le tunnel montait alors sous l'utilisateur. Si l'enregistrement WARP
     * est bridé, l'authentification repartait dans un tunnel mort — le piège
     * même que la v71 devait supprimer. Allonger le délai n'aurait fait que le
     * déplacer : il faut que la page repousse activement l'échéance.
     *
     * Sans effet une fois le tunnel demandé : on ne redescend jamais.
     */
    private void repousserSecoursVpn() {
        if (vpnDemarre) return;
        vpnHealth.removeCallbacks(vpnSecours);
        vpnHealth.postDelayed(vpnSecours, VPN_SECOURS_MS);
    }

    /**
     * Monte réellement le tunnel. Appelé par le pont JavaScript dès que la
     * session est établie, ou par le filet de sécurité. Idempotent : la page
     * peut le signaler sans précaution, les appels suivants ne font rien.
     * À APPELER SUR LE THREAD UI — startActivityForResult l'exige.
     */
    private void demarrerVpn() {
        if (vpnDemarre) return;
        vpnDemarre = true;
        vpnHealth.removeCallbacks(vpnSecours);

        if (!vpnAutorise()) {
            Log.i(TAG, "VPN désactivé par préférence — démarrage ignoré");
            return;
        }
        com.pipsiflix.app.vpn.VpnManager m = com.pipsiflix.app.MainActivity.vpn();
        if (m == null) { Log.w(TAG, "VPN : gestionnaire absent"); return; }

        // Consentement Android : demandé sans rien bloquer. S'il est refusé ou
        // ignoré, la TV continue de fonctionner sans VPN.
        android.content.Intent prep = android.net.VpnService.prepare(this);
        if (prep != null) {
            try { startActivityForResult(prep, REQ_TV_VPN_CONSENT); }
            catch (Throwable t) { Log.w(TAG, "Consentement VPN impossible : " + t); }
        } else {
            new Thread(() -> connectVpn(m)).start();
        }
    }

    private void startVpnWatch() {
        com.pipsiflix.app.vpn.VpnPrefs prefs;
        final com.pipsiflix.app.vpn.VpnManager m;
        try {
            m = com.pipsiflix.app.MainActivity.ensureVpn(this);
            prefs = com.pipsiflix.app.MainActivity.vpnPrefs();
        } catch (Throwable t) {
            Log.w(TAG, "VPN indisponible : " + t);
            return;                                  // jamais bloquant
        }
        if (m == null || prefs == null) return;

        if (!vpnAutorise()) {
            Log.i(TAG, "VPN désactivé par préférence — surveillance non démarrée");
            return;
        }

        // Reconnexion réellement pilotée (le tick ne faisait que changer d'état).
        m.setReconnector(() -> {
            if (vpnRetries >= VPN_MAX_RETRIES) {
                // Repli assumé : plutôt que de laisser le trafic de l'application
                // dans un tunnel mort (vidéo qui ne repart jamais), on coupe le
                // tunnel et on repasse en clair. L'utilisateur garde une image.
                Log.w(TAG, "VPN irrécupérable après " + vpnRetries
                         + " essais — bascule en clair pour ne pas bloquer la lecture");
                new Thread(m::disconnect).start();
                return;
            }
            vpnRetries++;
            Log.i(TAG, "VPN : reconnexion " + vpnRetries + "/" + VPN_MAX_RETRIES);
            new Thread(() -> connectVpn(m)).start();
        });
        m.addListener((st, cur) -> {
            if (st == com.pipsiflix.app.vpn.VpnManager.State.CONNECTED) vpnRetries = 0;
        });

        // On arme la surveillance, mais on NE CONNECTE PAS ici : c'est
        // connectVpnNow(), appelé dès que la session est établie, qui monte le
        // tunnel. onHealthTick() sort immédiatement tant que l'état n'est pas
        // CONNECTED, l'armer d'avance est donc sans effet.
        vpnHealth.removeCallbacks(vpnSecours);
        vpnHealth.postDelayed(vpnSecours, VPN_SECOURS_MS);
        vpnHealth.removeCallbacks(vpnHealthTick);
        vpnHealth.postDelayed(vpnHealthTick, VPN_TICK_MS);
    }

    /** Assemble les serveurs puis connecte. À APPELER SUR UN THREAD DE FOND. */
    private void connectVpn(com.pipsiflix.app.vpn.VpnManager m) {
        try {
            if (m.getServers().isEmpty()) {
                java.util.List<com.pipsiflix.app.vpn.VpnServer> servers =
                    new java.util.ArrayList<>();
                com.pipsiflix.app.vpn.VpnServer warp =
                    com.pipsiflix.app.vpn.WarpProvisioner.getOrCreate(this);
                if (warp != null) servers.add(warp);
                servers.addAll(com.pipsiflix.app.vpn.VpnServers.loadFromAssets(this));
                if (servers.isEmpty()) { Log.w(TAG, "Aucun serveur VPN disponible"); return; }
                m.setServers(servers);
            }
            m.connectFastest(com.pipsiflix.app.vpn.LatencyProbe.tcpPinger());
        } catch (Throwable t) {
            Log.w(TAG, "Connexion VPN échouée : " + t);
        }
    }

}
