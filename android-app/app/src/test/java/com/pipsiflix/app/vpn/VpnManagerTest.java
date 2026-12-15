package com.pipsiflix.app.vpn;

import static org.junit.Assert.*;
import com.wireguard.config.Config;
import java.io.BufferedReader;
import java.io.StringReader;
import java.util.*;
import org.junit.Test;

public class VpnManagerTest {
    static class FakeBackend implements WgBackend {
        boolean up = false; boolean failNext = false; long hsAge = 0;
        public void up(Config c) throws Exception { if (failNext) throw new RuntimeException("fail"); up = true; }
        public void down() { up = false; }
        public boolean isUp() { return up; }
        public long lastHandshakeAgeSec() { return hsAge; }
    }
    private VpnServer srv(String id) throws Exception {
        String c = "[Interface]\nPrivateKey = aGVsbG8gd29ybGQgcHJpdmF0ZSBrZXkgMzJieXRlcyE=\n" +
            "Address=10.0.0.2/32\nDNS=10.0.0.1\n[Peer]\nPublicKey = eHl6enkgc2VydmVyIHB1YmxpYyBrZXkgMzJieXRlcyE=\n" +
            "Endpoint=1.2.3.4:51820\nAllowedIPs=0.0.0.0/0\n";
        return new VpnServer(id, id, Config.parse(new BufferedReader(new StringReader(c))));
    }

    @Test public void connect_reachesConnected() throws Exception {
        FakeBackend b = new FakeBackend();
        VpnManager m = new VpnManager(b, "com.pipsiflix.app");
        VpnServer s = srv("a"); m.setServers(Collections.singletonList(s));
        m.connect(s);
        assertEquals(VpnManager.State.CONNECTED, m.getState());
        assertEquals("a", m.getCurrent().id);
        assertTrue(b.isUp());
    }

    @Test public void up_failure_goesError() throws Exception {
        FakeBackend b = new FakeBackend(); b.failNext = true;
        VpnManager m = new VpnManager(b, "com.pipsiflix.app");
        m.connect(srv("a"));
        assertEquals(VpnManager.State.ERROR, m.getState());
    }

    @Test public void healthTick_staleHandshake_reconnects() throws Exception {
        FakeBackend b = new FakeBackend();
        VpnManager m = new VpnManager(b, "com.pipsiflix.app");
        m.connect(srv("a"));
        b.up = false; // tunnel tombé
        m.onHealthTick();
        assertEquals(VpnManager.State.RECONNECTING, m.getState());
    }

    @Test public void disconnect_goesIdle() throws Exception {
        FakeBackend b = new FakeBackend();
        VpnManager m = new VpnManager(b, "com.pipsiflix.app");
        m.connect(srv("a")); m.disconnect();
        assertEquals(VpnManager.State.IDLE, m.getState());
        assertFalse(b.isUp());
    }

    // ── Reconnexion automatique après chute du tunnel ─────────────────────
    // onHealthTick() se contentait de passer en RECONNECTING sans que RIEN ne
    // relance la connexion : sur TV le tunnel restait mort jusqu'au prochain
    // lancement manuel. Il doit maintenant notifier un Reconnector.
    @Test public void healthTick_tunnelMort_declencheReconnexion() throws Exception {
        FakeBackend b = new FakeBackend();
        VpnManager m = new VpnManager(b, "com.pipsiflix.app");
        final int[] appels = {0};
        m.setReconnector(() -> appels[0]++);
        m.connect(srv("a"));
        assertEquals(VpnManager.State.CONNECTED, m.getState());
        b.hsAge = 999;                       // poignée de main périmée
        m.onHealthTick();
        assertEquals(VpnManager.State.RECONNECTING, m.getState());
        assertEquals("le tick doit demander une reconnexion", 1, appels[0]);
    }

    @Test public void healthTick_tunnelSain_neReconnectePas() throws Exception {
        FakeBackend b = new FakeBackend();
        VpnManager m = new VpnManager(b, "com.pipsiflix.app");
        final int[] appels = {0};
        m.setReconnector(() -> appels[0]++);
        m.connect(srv("a"));
        b.hsAge = 5;                         // tunnel frais
        m.onHealthTick();
        assertEquals(VpnManager.State.CONNECTED, m.getState());
        assertEquals(0, appels[0]);
    }

    @Test public void healthTick_backendTombe_declencheReconnexion() throws Exception {
        FakeBackend b = new FakeBackend();
        VpnManager m = new VpnManager(b, "com.pipsiflix.app");
        final int[] appels = {0};
        m.setReconnector(() -> appels[0]++);
        m.connect(srv("a"));
        b.up = false;                        // service VPN tué par le système
        m.onHealthTick();
        assertEquals(VpnManager.State.RECONNECTING, m.getState());
        assertEquals(1, appels[0]);
    }

    // 15/12, TV du salon : deux connect() a 1 ms d'ecart → tun0 + tun1.
    @Test public void connect_simultanes_neMontentQuUnTunnelALaFois() throws Exception {
        final int[] enCours = {0}, max = {0};
        WgBackend lent = new FakeBackend() {
            public void up(Config c) throws Exception {
                synchronized (max) { enCours[0]++; max[0] = Math.max(max[0], enCours[0]); }
                Thread.sleep(50);
                synchronized (max) { enCours[0]--; }
                super.up(c);
            }
        };
        final VpnManager m = new VpnManager(lent, "com.pipsiflix.app");
        final VpnServer s = srv("a");
        Thread t1 = new Thread(() -> m.connect(s)), t2 = new Thread(() -> m.connect(s));
        t1.start(); t2.start(); t1.join(); t2.join();
        assertEquals(1, max[0]);
        assertEquals(VpnManager.State.CONNECTED, m.getState());
    }
}
