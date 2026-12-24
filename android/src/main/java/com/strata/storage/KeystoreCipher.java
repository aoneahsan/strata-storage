package com.strata.storage;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;
import java.security.ProviderException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Encryption with two keys that never leave the Android Keystore: AES-256-GCM for
 * entries, and HMAC-SHA256 to turn a key name into an opaque, stable entry name.
 */
final class KeystoreCipher {
    private static final String PROVIDER = "AndroidKeyStore";
    private static final String VALUE_ALIAS = "strata_storage_value_key_v2";
    private static final String NAME_ALIAS = "strata_storage_name_key_v2";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final Key valueKey;
    private final Key nameKey;

    private KeystoreCipher(Key valueKey, Key nameKey) {
        this.valueKey = valueKey;
        this.nameKey = nameKey;
    }

    /**
     * Load the keys.
     *
     * @param create make missing keys. Pass false when entries already exist: a new
     *               key could never read them, and would make them look absent.
     */
    static KeystoreCipher open(boolean create) throws GeneralSecurityException, IOException {
        try {
            KeyStore keyStore = KeyStore.getInstance(PROVIDER);
            keyStore.load(null);
            if (create && !keyStore.containsAlias(VALUE_ALIAS)) {
                generate(KeyProperties.KEY_ALGORITHM_AES, new KeyGenParameterSpec.Builder(
                        VALUE_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build());
            }
            if (create && !keyStore.containsAlias(NAME_ALIAS)) {
                generate(KeyProperties.KEY_ALGORITHM_HMAC_SHA256, new KeyGenParameterSpec.Builder(
                        NAME_ALIAS, KeyProperties.PURPOSE_SIGN)
                    .build());
            }
            Key valueKey = keyStore.getKey(VALUE_ALIAS, null);
            Key nameKey = keyStore.getKey(NAME_ALIAS, null);
            if (valueKey == null || nameKey == null) {
                throw new GeneralSecurityException("The encryption key is not on this device");
            }
            return new KeystoreCipher(valueKey, nameKey);
        } catch (ProviderException e) {
            throw new GeneralSecurityException("The Android Keystore failed", e);
        }
    }

    private static void generate(String algorithm, KeyGenParameterSpec spec)
            throws GeneralSecurityException {
        KeyGenerator generator = KeyGenerator.getInstance(algorithm, PROVIDER);
        generator.init(spec);
        generator.generateKey();
    }

    /** The opaque name an entry is stored under. */
    String entryName(String key) throws GeneralSecurityException {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(nameKey);
            return Base64.encodeToString(
                mac.doFinal(key.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        } catch (ProviderException e) {
            throw new GeneralSecurityException("The Android Keystore failed", e);
        }
    }

    /** @return base64(iv || ciphertext), bound to {@code context} so it cannot be moved elsewhere. */
    String encrypt(byte[] plain, String context) throws GeneralSecurityException {
        try {
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, valueKey);
            cipher.updateAAD(context.getBytes(StandardCharsets.UTF_8));
            byte[] iv = cipher.getIV();
            byte[] sealed = cipher.doFinal(plain);
            if (iv.length != IV_BYTES) {
                throw new GeneralSecurityException("Unexpected IV length " + iv.length);
            }
            return Base64.encodeToString(
                ByteBuffer.allocate(iv.length + sealed.length).put(iv).put(sealed).array(),
                Base64.NO_WRAP);
        } catch (ProviderException e) {
            throw new GeneralSecurityException("The Android Keystore failed", e);
        }
    }

    byte[] decrypt(String stored, String context) throws GeneralSecurityException {
        try {
            byte[] bytes = Base64.decode(stored, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, valueKey, new GCMParameterSpec(TAG_BITS, bytes, 0, IV_BYTES));
            cipher.updateAAD(context.getBytes(StandardCharsets.UTF_8));
            return cipher.doFinal(bytes, IV_BYTES, bytes.length - IV_BYTES);
        } catch (GeneralSecurityException | IllegalArgumentException | ProviderException e) {
            // Android's own exception for this often has no message at all.
            throw new GeneralSecurityException(
                "The stored entry is damaged or was encrypted with another key", e);
        }
    }
}
