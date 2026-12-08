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
package io.uhndata.iap.auth.keys.api;

import java.security.KeyPair;

import javax.crypto.SecretKey;

import org.jetbrains.annotations.NotNull;

/**
 * Keeps the keys a bundle signs with, in the repository, so every instance sharing the repository uses the same ones.
 * A key is generated the first time a bundle asks for it, and the same key is given ever after.
 *
 * <p>Each bundle has its own keys: the service a bundle gets reads and stores only that bundle's, so two bundles may
 * use one name for different keys, and neither can reach the other's.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public interface KeyStorage
{
    /**
     * A secret key of this bundle, such as one that signs with an HMAC.
     *
     * @param name names the key among this bundle's keys, in ASCII letters, digits and dashes
     * @param algorithm the {@link javax.crypto.KeyGenerator} algorithm a new key is generated for, such as
     *     {@code HmacSHA256}; a stored key must have been generated for the same one
     * @return the key
     * @throws KeyUnavailableException if the key cannot be read, generated or stored
     * @throws IllegalArgumentException if the name holds anything but ASCII letters, digits and dashes
     */
    @NotNull
    SecretKey getSecretKey(@NotNull String name, @NotNull String algorithm) throws KeyUnavailableException;

    /**
     * A key pair of this bundle, such as one whose private key signs tokens that others check with its public key.
     *
     * @param name names the key pair among this bundle's keys, in ASCII letters, digits and dashes
     * @param algorithm the {@link java.security.KeyPairGenerator} algorithm a new pair is generated for, such as
     *     {@code RSA}; a stored pair must have been generated for the same one
     * @return the key pair
     * @throws KeyUnavailableException if the key pair cannot be read, generated or stored
     * @throws IllegalArgumentException if the name holds anything but ASCII letters, digits and dashes
     */
    @NotNull
    KeyPair getKeyPair(@NotNull String name, @NotNull String algorithm) throws KeyUnavailableException;
}
