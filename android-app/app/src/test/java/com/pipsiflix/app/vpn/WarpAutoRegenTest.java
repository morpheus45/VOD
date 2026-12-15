package com.pipsiflix.app.vpn;

import static org.junit.Assert.*;
import org.junit.Test;

public class WarpAutoRegenTest {
    private static final long T = 1_000_000_000L;
    private static final long JAMAIS = Long.MIN_VALUE / 2;

    @Test public void deuxReprises_attendent() {
        assertFalse(WarpAutoRegen.doitRegenerer(true, 2, T, JAMAIS));
    }
    @Test public void troisiemeReprise_regenere() {
        assertTrue(WarpAutoRegen.doitRegenerer(true, 3, T, JAMAIS));
    }
    @Test public void sansVpn_neFaitRien() {
        assertFalse(WarpAutoRegen.doitRegenerer(false, 10, T, JAMAIS));
    }
    @Test public void delaiMinimal_respecte() {
        assertFalse(WarpAutoRegen.doitRegenerer(true, 5, T, T - WarpAutoRegen.DELAI_MIN_MS + 1));
        assertTrue(WarpAutoRegen.doitRegenerer(true, 5, T, T - WarpAutoRegen.DELAI_MIN_MS));
    }
}
