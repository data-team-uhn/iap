/*
 * Copyright 2026 DATA @ UHN. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package io.uhndata.iap.auth.keys.internal;

import java.security.GeneralSecurityException;
import java.security.spec.InvalidKeySpecException;
import java.util.Base64;
import java.util.Map;

import org.apache.sling.api.resource.ValueMap;

/**
 * How one kind of key is generated, stored as the properties of its node, and read back from them.
 *
 * @param <K> the kind of key
 * @version $Id$
 * @since 0.1.0
 */
interface KeyFormat<K>
{
    /**
     * The name stored beside a key of this format, which tells a secret key from a key pair.
     *
     * @return the format's name
     */
    String name();

    /**
     * Generates a new key.
     *
     * @param algorithm what the key is generated for
     * @return the key
     * @throws GeneralSecurityException if the algorithm is unknown
     */
    K generate(String algorithm) throws GeneralSecurityException;

    /**
     * The properties that store a key.
     *
     * @param key the key
     * @return each encoding of the key, by property name
     */
    Map<String, Object> encode(K key);

    /**
     * Reads a key back from its stored properties.
     *
     * @param stored the properties of the key's node
     * @param algorithm what the key was generated for
     * @return the key
     * @throws GeneralSecurityException if the stored key is missing or cannot be decoded
     */
    K decode(ValueMap stored, String algorithm) throws GeneralSecurityException;

    /**
     * The bytes a property holds in Base64.
     *
     * @param stored the properties of the key's node
     * @param property the property's name
     * @return the decoded bytes
     * @throws InvalidKeySpecException if the property is missing or does not hold Base64
     */
    default byte[] storedBytes(final ValueMap stored, final String property) throws InvalidKeySpecException
    {
        final String encoded = stored.get(property, String.class);
        if (encoded == null) {
            throw new InvalidKeySpecException("No " + property + " is stored");
        }
        try {
            return Base64.getDecoder().decode(encoded);
        } catch (final IllegalArgumentException e) {
            throw new InvalidKeySpecException("The stored " + property + " is not Base64", e);
        }
    }
}
