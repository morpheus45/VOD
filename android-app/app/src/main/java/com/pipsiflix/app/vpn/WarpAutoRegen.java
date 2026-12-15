package com.pipsiflix.app.vpn;

import android.content.Context;
import android.util.Log;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Regenere tout seul un tunnel WARP bride.
 *
 * Mesure du 15/12 sur une Fire TV : tunnel monte, poignee de main valide, mais
 * ~28 Ko/s puis ~150 o/s (une chaine en direct demande 300 a 600 Ko/s). Le
 * lecteur affichait « Flux interrompu — reprise (n/40) » toutes les ~18 s. Seul
 * le bouton manuel « Regenerer le tunnel » reparait : le lecteur le declenche
 * desormais lui-meme des la 3e reprise d'un incident, au plus une fois toutes
 * les 10 minutes (pas de martelage de l'API d'enregistrement WARP).
 */
public final class WarpAutoRegen {
    static final int  REPRISES_AVANT_REGEN = 3;
    static final long DELAI_MIN_MS = 10 * 60_000L;

    private static final AtomicBoolean enCours = new AtomicBoolean(false);
    private static volatile long derniereMs = Long.MIN_VALUE / 2;

    /** Logique pure, testable en JVM. */
    static boolean doitRegenerer(boolean tunnelActif, int reprises, long maintenantMs, long derniereMs) {
        return tunnelActif && reprises >= REPRISES_AVANT_REGEN && maintenantMs - derniereMs >= DELAI_MIN_MS;
    }

    /** A appeler a chaque reprise du lecteur. Sans effet si le VPN n'est pas actif. */
    public static void surReprise(Context ctx, VpnManager vpn, int reprises) {
        final long now = System.currentTimeMillis();
        if (vpn == null || !doitRegenerer(vpn.getState() == VpnManager.State.CONNECTED,
                                          reprises, now, derniereMs)) return;
        if (!enCours.compareAndSet(false, true)) return;
        derniereMs = now;
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                Log.w("WarpAutoRegen", "Tunnel bride (" + reprises + " reprises) : regeneration");
                vpn.disconnect();   // l'enregistrement doit sortir HORS du tunnel bride
                VpnServer neuf = WarpProvisioner.regenerate(app);
                List<VpnServer> l = new ArrayList<>();
                if (neuf != null) l.add(neuf);
                l.addAll(VpnServers.loadFromAssets(app));
                vpn.setServers(l);
                vpn.connectFastest(LatencyProbe.tcpPinger());
            } catch (Throwable t) {
                Log.w("WarpAutoRegen", "Regeneration echouee : " + t);
            } finally {
                enCours.set(false);
            }
        }).start();
    }

    private WarpAutoRegen() {}
}
