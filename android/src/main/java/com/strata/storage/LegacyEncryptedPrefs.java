package com.strata.storage;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import com.google.crypto.tink.Aead;
import com.google.crypto.tink.DeterministicAead;
import com.google.crypto.tink.KeysetHandle;
import com.google.crypto.tink.RegistryConfiguration;
import com.google.crypto.tink.aead.AeadConfig;
import com.google.crypto.tink.daead.DeterministicAeadConfig;
import com.google.crypto.tink.integration.android.AndroidKeysetManager;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.ProviderException;
import java.util.ArrayList;
import java.util.List;

/**
 * Reads the file Strata 4.x wrote through Jetpack's EncryptedSharedPreferences, so its
 * values can move to the current store. It never adds an entry and never makes a key.
 *
 * Format: the file holds two Tink keysets wrapped by a Keystore master key. An entry's
 * name is base64(AES-SIV(key, aad = file name)); its value is base64(AES-GCM(type id ||
 * length || UTF-8 text, aad = the encrypted name)).
 */
final class LegacyEncryptedPrefs {
    private static final String KEY_KEYSET = "__androidx_security_crypto_encrypted_prefs_key_keyset__";
    private static final String VALUE_KEYSET = "__androidx_security_crypto_encrypted_prefs_value_keyset__";
    private static final String MASTER_KEY_URI = "android-keystore://_androidx_security_master_key_";
    private static final String NULL_VALUE = "__NULL__";
    private static final int TYPE_STRING = 0;

    private final Context context;
    private final String fileName;
    private final SharedPreferences prefs;
    private DeterministicAead names;
    private Aead values;

    LegacyEncryptedPrefs(Context context, String fileName) {
        this.context = context;
        this.fileName = fileName;
        this.prefs = context.getSharedPreferences(fileName, Context.MODE_PRIVATE);
    }

    /** Whether the old file still holds anything. Needs no key. */
    boolean hasEntries() {
        return prefs.contains(KEY_KEYSET) && prefs.contains(VALUE_KEYSET) && prefs.getAll().size() > 2;
    }

    private void open() throws GeneralSecurityException, IOException {
        if (names != null && values != null) {
            return;
        }
        try {
            DeterministicAeadConfig.register();
            AeadConfig.register();
            DeterministicAead openedNames = keyset(KEY_KEYSET)
                .getPrimitive(RegistryConfiguration.get(), DeterministicAead.class);
            values = keyset(VALUE_KEYSET).getPrimitive(RegistryConfiguration.get(), Aead.class);
            names = openedNames;
        } catch (ProviderException e) {
            throw new GeneralSecurityException("The Android Keystore failed", e);
        }
    }

    /** No key template is given, so a missing keyset is an error and never a new keyset. */
    private KeysetHandle keyset(String name) throws GeneralSecurityException, IOException {
        return new AndroidKeysetManager.Builder()
            .withSharedPref(context, name, fileName)
            .withMasterKeyUri(MASTER_KEY_URI)
            .build()
            .getKeysetHandle();
    }

    private String entryName(String key) throws GeneralSecurityException, IOException {
        open();
        return Base64.encodeToString(names.encryptDeterministically(
            key.getBytes(StandardCharsets.UTF_8), fileName.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
    }

    boolean has(String key) throws GeneralSecurityException, IOException {
        return hasEntries() && prefs.contains(entryName(key));
    }

    /** @return the stored text, or null when the old file has nothing under this key. */
    String get(String key) throws GeneralSecurityException, IOException {
        if (!hasEntries()) {
            return null;
        }
        String name = entryName(key);
        String stored = prefs.getString(name, null);
        if (stored == null) {
            return null;
        }
        try {
            ByteBuffer plain = ByteBuffer.wrap(values.decrypt(
                Base64.decode(stored, Base64.DEFAULT), name.getBytes(StandardCharsets.UTF_8)));
            int type = plain.getInt();
            if (type != TYPE_STRING) {
                throw new GeneralSecurityException("Unexpected value type " + type);
            }
            byte[] text = new byte[plain.getInt()];
            plain.get(text);
            String value = new String(text, StandardCharsets.UTF_8);
            return NULL_VALUE.equals(value) ? null : value;
        } catch (RuntimeException e) {
            throw new GeneralSecurityException("The stored entry is damaged", e);
        }
    }

    List<String> keys() throws GeneralSecurityException, IOException {
        List<String> found = new ArrayList<>();
        if (!hasEntries()) {
            return found;
        }
        open();
        byte[] aad = fileName.getBytes(StandardCharsets.UTF_8);
        for (String name : prefs.getAll().keySet()) {
            if (isKeyset(name)) {
                continue;
            }
            try {
                found.add(new String(names.decryptDeterministically(
                    Base64.decode(name, Base64.DEFAULT), aad), StandardCharsets.UTF_8));
            } catch (IllegalArgumentException e) {
                throw new GeneralSecurityException("An entry name is damaged", e);
            }
        }
        return found;
    }

    void remove(String key) throws GeneralSecurityException, IOException {
        if (!has(key)) {
            return;
        }
        commit(prefs.edit().remove(entryName(key)));
    }

    /**
     * Drop every entry, readable or not. The two keysets stay: an app's own native code
     * may hold the same file open, and would keep writing with keys the file had lost.
     */
    void clear() throws IOException {
        SharedPreferences.Editor editor = prefs.edit();
        for (String name : prefs.getAll().keySet()) {
            if (!isKeyset(name) && hasEntries()) {
                editor.remove(name);
            }
        }
        commit(editor);
    }

    private static boolean isKeyset(String name) {
        return KEY_KEYSET.equals(name) || VALUE_KEYSET.equals(name);
    }

    private static void commit(SharedPreferences.Editor editor) throws IOException {
        if (!editor.commit()) {
            throw new IOException("The change could not be written to disk");
        }
    }
}
