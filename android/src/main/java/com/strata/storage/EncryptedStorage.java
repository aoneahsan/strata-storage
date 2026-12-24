package com.strata.storage;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;
import java.io.IOException;
import java.lang.reflect.Array;
import java.nio.BufferUnderflowException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Encrypted key-value store. Names and values are encrypted with keys held in the
 * Android Keystore, and kept in an ordinary private SharedPreferences file.
 *
 * Values written by Strata 4.x stay readable: each moves to this store the first time
 * it is read, and the old copy is removed only after the new one is on disk.
 *
 * Every operation throws when it cannot do its job. "Nothing stored" (null) is never
 * the answer to a failure.
 */
public class EncryptedStorage {
    private static final String DEFAULT_NAME = "StrataSecureStorage";
    private static final String FILE_SUFFIX = ".v2";
    /** Not base64, so it can never collide with an entry name. */
    private static final String CHECK_ENTRY = "_check";
    /** Shared by all instances: two may be open on one file. */
    private static final Object LOCK = new Object();

    private final String fileName;
    private final SharedPreferences prefs;
    private final LegacyEncryptedPrefs legacy;
    private KeystoreCipher cipher;

    public EncryptedStorage(Context context) {
        this(context, DEFAULT_NAME);
    }

    /** Opens no key: a Keystore that is not ready yet fails one operation, not the whole store. */
    public EncryptedStorage(Context context, String name) {
        Context app = context.getApplicationContext();
        String baseName = name != null ? name : DEFAULT_NAME;
        fileName = baseName + FILE_SUFFIX;
        prefs = app.getSharedPreferences(fileName, Context.MODE_PRIVATE);
        legacy = new LegacyEncryptedPrefs(app, baseName);
    }

    /**
     * Load the keys and prove they are the ones this file was written with. A file
     * restored from a backup arrives without them; making new ones would turn every
     * stored value into "not found", so that case fails here instead.
     */
    private KeystoreCipher cipher() throws GeneralSecurityException, IOException {
        boolean empty = prefs.getAll().isEmpty();
        if (cipher != null && !empty) {
            return cipher;
        }
        KeystoreCipher opened;
        try {
            opened = KeystoreCipher.open(empty);
        } catch (GeneralSecurityException e) {
            throw new GeneralSecurityException("The secure store could not open its key: " + e.getMessage(), e);
        }
        if (empty) {
            String proof = opened.encrypt(
                opened.entryName(CHECK_ENTRY).getBytes(StandardCharsets.UTF_8), context(CHECK_ENTRY));
            commit(prefs.edit().putString(CHECK_ENTRY, proof));
        }
        if (!wroteThisFile(opened)) {
            throw new GeneralSecurityException(
                "This data was encrypted with a key that is not on this device; clear() starts over");
        }
        cipher = opened;
        return opened;
    }

    private boolean wroteThisFile(KeystoreCipher candidate) throws GeneralSecurityException {
        String proof = prefs.getString(CHECK_ENTRY, null);
        if (proof == null) {
            return false;
        }
        String expected = candidate.entryName(CHECK_ENTRY);
        try {
            byte[] found = candidate.decrypt(proof, context(CHECK_ENTRY));
            return expected.equals(new String(found, StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            Log.e("StrataStorage", "The secure store's key check failed", e);
            return false;
        }
    }

    private String context(String entryName) {
        return fileName + "/" + entryName;
    }

    public void set(String key, Object value) throws GeneralSecurityException, IOException {
        synchronized (LOCK) {
            write(key, toText(value));
            if (!legacy.hasEntries()) {
                return;
            }
            try {
                legacy.remove(key);
            } catch (GeneralSecurityException | IOException e) {
                // The new value is stored and is the one read from now on.
                Log.w("StrataStorage", "An older copy of a secure value could not be removed", e);
            }
        }
    }

    private void write(String key, String value) throws GeneralSecurityException, IOException {
        KeystoreCipher keys = cipher();
        String name = keys.entryName(key);
        byte[] keyBytes = key.getBytes(StandardCharsets.UTF_8);
        byte[] valueBytes = value.getBytes(StandardCharsets.UTF_8);
        byte[] plain = ByteBuffer.allocate(Integer.BYTES + keyBytes.length + valueBytes.length)
            .putInt(keyBytes.length).put(keyBytes).put(valueBytes).array();
        commit(prefs.edit().putString(name, keys.encrypt(plain, context(name))));
    }

    /** @return the stored text, or null only when nothing is stored under this key. */
    public String get(String key) throws GeneralSecurityException, IOException {
        synchronized (LOCK) {
            KeystoreCipher keys = cipher();
            String name = keys.entryName(key);
            if (prefs.contains(name)) {
                return read(keys, name)[1];
            }
            String old = legacy.get(key);
            if (old != null) {
                try {
                    write(key, old);
                    legacy.remove(key);
                } catch (GeneralSecurityException | IOException e) {
                    // The value was read; moving it is tried again on the next read.
                    Log.w("StrataStorage", "A secure value could not be moved to the new store", e);
                }
            }
            return old;
        }
    }

    /** @return the key and the value of one entry. */
    private String[] read(KeystoreCipher keys, String name) throws GeneralSecurityException {
        ByteBuffer plain = ByteBuffer.wrap(keys.decrypt(prefs.getString(name, ""), context(name)));
        try {
            byte[] key = new byte[plain.getInt()];
            plain.get(key);
            byte[] value = new byte[plain.remaining()];
            plain.get(value);
            return new String[] {
                new String(key, StandardCharsets.UTF_8), new String(value, StandardCharsets.UTF_8)
            };
        } catch (BufferUnderflowException | NegativeArraySizeException e) {
            throw new GeneralSecurityException("The stored entry is damaged", e);
        }
    }

    public void remove(String key) throws GeneralSecurityException, IOException {
        synchronized (LOCK) {
            // The old copy first: stopping halfway must not bring an older value back.
            legacy.remove(key);
            commit(prefs.edit().remove(cipher().entryName(key)));
        }
    }

    public void clear() throws GeneralSecurityException, IOException {
        clear(null);
    }

    /** Clearing everything needs no key, so it also recovers a store whose key is gone. */
    public void clear(String prefix) throws GeneralSecurityException, IOException {
        synchronized (LOCK) {
            if (prefix == null) {
                legacy.clear();
                commit(prefs.edit().clear());
                cipher = null;
                return;
            }
            for (String key : keys(prefix)) {
                remove(key);
            }
        }
    }

    public List<String> keys() throws GeneralSecurityException, IOException {
        return keys(null);
    }

    public List<String> keys(String pattern) throws GeneralSecurityException, IOException {
        synchronized (LOCK) {
            Set<String> all = new LinkedHashSet<>(entries().keySet());
            all.addAll(legacy.keys());
            List<String> matching = new ArrayList<>();
            for (String key : all) {
                if (pattern == null || key.contains(pattern)) {
                    matching.add(key);
                }
            }
            return matching;
        }
    }

    private Map<String, String> entries() throws GeneralSecurityException, IOException {
        KeystoreCipher keys = cipher();
        Map<String, String> found = new LinkedHashMap<>();
        for (String name : prefs.getAll().keySet()) {
            if (!CHECK_ENTRY.equals(name)) {
                String[] entry = read(keys, name);
                found.put(entry[0], entry[1]);
            }
        }
        return found;
    }

    public boolean has(String key) throws GeneralSecurityException, IOException {
        synchronized (LOCK) {
            return prefs.contains(cipher().entryName(key)) || legacy.has(key);
        }
    }

    public SizeInfo size() throws GeneralSecurityException, IOException {
        synchronized (LOCK) {
            Map<String, String> all = entries();
            for (String key : legacy.keys()) {
                if (!all.containsKey(key)) {
                    all.put(key, legacy.get(key));
                }
            }
            long total = 0;
            for (Map.Entry<String, String> entry : all.entrySet()) {
                total += entry.getKey().getBytes(StandardCharsets.UTF_8).length;
                if (entry.getValue() != null) {
                    total += entry.getValue().getBytes(StandardCharsets.UTF_8).length;
                }
            }
            return new SizeInfo(total, all.size());
        }
    }

    private static void commit(SharedPreferences.Editor editor) throws IOException {
        if (!editor.commit()) {
            throw new IOException("The change could not be written to disk");
        }
    }

    private String toText(Object value) {
        if (value instanceof String || value instanceof JSONObject) {
            return value.toString();
        }
        try {
            return objectToJsonString(value);
        } catch (Exception e) {
            return String.valueOf(value);
        }
    }

    /**
     * Convert an object to JSON string using reflection
     */
    private String objectToJsonString(Object obj) throws Exception {
        if (obj == null) {
            return "null";
        }
        
        if (obj instanceof String || obj instanceof Number || obj instanceof Boolean) {
            return obj.toString();
        }
        
        if (obj instanceof Map) {
            JSONObject jsonObj = new JSONObject();
            Map<?, ?> map = (Map<?, ?>) obj;
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                String key = entry.getKey().toString();
                jsonObj.put(key, entry.getValue());
            }
            return jsonObj.toString();
        }
        
        if (obj instanceof List || obj.getClass().isArray()) {
            JSONArray jsonArray = new JSONArray();
            if (obj instanceof List) {
                List<?> list = (List<?>) obj;
                for (Object item : list) {
                    jsonArray.put(item);
                }
            } else {
                // Use java.lang.reflect.Array so EVERY array type round-trips,
                // including primitive arrays (int[], long[], double[], boolean[],
                // ...). A direct `(Object[]) obj` cast throws ClassCastException for
                // primitive arrays, which the caller would swallow and replace with
                // the lossy `value.toString()` (e.g. "[I@1a2b3c"). Array.get boxes
                // each primitive element so JSONArray.put stores a real value.
                int len = Array.getLength(obj);
                for (int i = 0; i < len; i++) {
                    jsonArray.put(Array.get(obj, i));
                }
            }
            return jsonArray.toString();
        }
        
        // For other objects, create a simple JSON object with their string representation
        JSONObject jsonObj = new JSONObject();
        jsonObj.put("value", obj.toString());
        jsonObj.put("type", obj.getClass().getSimpleName());
        return jsonObj.toString();
    }
    
    /**
     * Size information class
     */
    public static class SizeInfo {
        public final long total;
        public final int count;
        
        public SizeInfo(long total, int count) {
            this.total = total;
            this.count = count;
        }
    }
}
