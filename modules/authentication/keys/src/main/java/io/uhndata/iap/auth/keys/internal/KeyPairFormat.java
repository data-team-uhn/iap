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
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.Map;

import org.apache.sling.api.resource.ValueMap;

/**
 * A key pair, stored as its public key X.509-encoded and its private key PKCS#8-encoded.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class KeyPairFormat implements KeyFormat<KeyPair>
{
    private static final String PUBLIC_PROPERTY = "public";

    private static final String PRIVATE_PROPERTY = "private";

    @Override
    public String name()
    {
        return "pair";
    }

    @Override
    public KeyPair generate(final String algorithm) throws GeneralSecurityException
    {
        return KeyPairGenerator.getInstance(algorithm).generateKeyPair();
    }

    @Override
    public Map<String, Object> encode(final KeyPair key)
    {
        final Base64.Encoder encoder = Base64.getEncoder();
        return Map.of(PUBLIC_PROPERTY, encoder.encodeToString(key.getPublic().getEncoded()),
            PRIVATE_PROPERTY, encoder.encodeToString(key.getPrivate().getEncoded()));
    }

    @Override
    public KeyPair decode(final ValueMap stored, final String algorithm) throws GeneralSecurityException
    {
        final KeyFactory factory = KeyFactory.getInstance(algorithm);
        return new KeyPair(factory.generatePublic(new X509EncodedKeySpec(storedBytes(stored, PUBLIC_PROPERTY))),
            factory.generatePrivate(new PKCS8EncodedKeySpec(storedBytes(stored, PRIVATE_PROPERTY))));
    }
}
