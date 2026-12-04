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
import java.util.Base64;
import java.util.Map;

import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.apache.sling.api.resource.ValueMap;

/**
 * A secret key, stored as its raw bytes.
 *
 * @version $Id$
 * @since 0.1.0
 */
final class SecretKeyFormat implements KeyFormat<SecretKey>
{
    private static final String KEY_PROPERTY = "key";

    @Override
    public String name()
    {
        return "secret";
    }

    @Override
    public SecretKey generate(final String algorithm) throws GeneralSecurityException
    {
        return KeyGenerator.getInstance(algorithm).generateKey();
    }

    @Override
    public Map<String, Object> encode(final SecretKey key)
    {
        return Map.of(KEY_PROPERTY, Base64.getEncoder().encodeToString(key.getEncoded()));
    }

    @Override
    public SecretKey decode(final ValueMap stored, final String algorithm) throws GeneralSecurityException
    {
        return new SecretKeySpec(storedBytes(stored, KEY_PROPERTY), algorithm);
    }
}
