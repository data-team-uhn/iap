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

import java.security.KeyPair;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

import javax.crypto.SecretKey;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.wrappers.ValueMapDecorator;
import org.apache.sling.testing.mock.sling.ResourceResolverType;
import org.apache.sling.testing.mock.sling.junit5.SlingContext;
import org.apache.sling.testing.mock.sling.junit5.SlingContextExtension;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.osgi.framework.Bundle;
import org.osgi.service.component.ComponentContext;

import io.uhndata.iap.auth.keys.api.KeyUnavailableException;
import io.uhndata.iap.utils.testing.TestResolverFactory;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Tests for {@link RepositoryKeyStorage}.
 *
 * @version $Id$
 */
@ExtendWith(SlingContextExtension.class)
class RepositoryKeyStorageTest
{
    private static final String OWNER = "io.uhndata.iap.sessions";

    private static final String HMAC = "HmacSHA256";

    private static final String NAME = "session";

    private static final String KEY_PATH = RepositoryKeyStorage.KEYS_ROOT + "/" + OWNER + "/" + NAME;

    private final SlingContext context = new SlingContext(ResourceResolverType.RESOURCERESOLVER_MOCK);

    private RepositoryKeyStorage storage;

    @BeforeEach
    void setUp()
    {
        this.context.create().resource(RepositoryKeyStorage.KEYS_ROOT);
        this.storage = storageOf(OWNER);
    }

    @Test
    void generatesASecretKeyOnceAndGivesTheSameOneEverAfter() throws Exception
    {
        final SecretKey first = this.storage.getSecretKey(NAME, HMAC);

        assertEquals(HMAC, first.getAlgorithm());
        assertArrayEquals(first.getEncoded(), this.storage.getSecretKey(NAME, HMAC).getEncoded());
        assertEquals("secret", this.context.resourceResolver().getResource(KEY_PATH).getValueMap()
            .get(RepositoryKeyStorage.FORMAT_PROPERTY, String.class));
    }

    @Test
    void generatesAKeyPairOnceAndGivesTheSameOneEverAfter() throws Exception
    {
        final KeyPair first = this.storage.getKeyPair(NAME, "EC");
        final KeyPair again = this.storage.getKeyPair(NAME, "EC");

        assertArrayEquals(first.getPublic().getEncoded(), again.getPublic().getEncoded());
        assertArrayEquals(first.getPrivate().getEncoded(), again.getPrivate().getEncoded());
    }

    @Test
    void keepsEachBundlesKeysApart() throws Exception
    {
        final SecretKey mine = this.storage.getSecretKey(NAME, HMAC);
        final SecretKey theirs = storageOf("io.uhndata.iap.other").getSecretKey(NAME, HMAC);

        assertFalse(Arrays.equals(mine.getEncoded(), theirs.getEncoded()));
    }

    @Test
    void servesTheBundleThatAskedForIt() throws Exception
    {
        final Bundle bundle = mock(Bundle.class);
        when(bundle.getSymbolicName()).thenReturn(OWNER);
        final ComponentContext component = mock(ComponentContext.class);
        when(component.getUsingBundle()).thenReturn(bundle);

        new RepositoryKeyStorage(TestResolverFactory.serving(this.context.resourceResolver()), component)
            .getSecretKey(NAME, HMAC);

        assertEquals(HMAC, this.context.resourceResolver().getResource(KEY_PATH).getValueMap()
            .get(RepositoryKeyStorage.ALGORITHM_PROPERTY, String.class));
    }

    @Test
    void refusesAKeyStoredForAnotherAlgorithmOrAsAnotherKind() throws Exception
    {
        this.storage.getSecretKey(NAME, HMAC);

        assertThrows(KeyUnavailableException.class, () -> this.storage.getSecretKey(NAME, "HmacSHA512"));
        assertThrows(KeyUnavailableException.class, () -> this.storage.getKeyPair(NAME, HMAC));
    }

    @Test
    void refusesANameThatCouldReachAnotherNode()
    {
        assertThrows(IllegalArgumentException.class, () -> this.storage.getSecretKey("../other", HMAC));
    }

    @Test
    void failsForAnUnknownAlgorithm()
    {
        assertThrows(KeyUnavailableException.class, () -> this.storage.getSecretKey(NAME, "NoSuchAlgorithm"));
    }

    @Test
    void failsOnAStoredKeyThatCannotBeDecoded()
    {
        stored("missing", Map.of());
        stored("garbled", Map.of("key", "not base64!"));

        assertThrows(KeyUnavailableException.class, () -> this.storage.getSecretKey("missing", HMAC));
        assertThrows(KeyUnavailableException.class, () -> this.storage.getSecretKey("garbled", HMAC));
    }

    @Test
    void failsWithoutTheRootThatRepoinitCreates()
    {
        final RepositoryKeyStorage nowhere = new RepositoryKeyStorage(
            TestResolverFactory.serving(mock(ResourceResolver.class)), OWNER);

        assertThrows(KeyUnavailableException.class, () -> nowhere.getSecretKey(NAME, HMAC));
    }

    @Test
    void failsWhenTheServiceUserCannotLogIn()
    {
        final RepositoryKeyStorage locked = new RepositoryKeyStorage(TestResolverFactory.withoutServiceUser(), OWNER);

        assertThrows(KeyUnavailableException.class, () -> locked.getSecretKey(NAME, HMAC));
    }

    @Test
    void takesTheKeyAnotherInstanceStoredFirst() throws Exception
    {
        final byte[] winner = new byte[32];
        final ResourceResolver resolver = losingResolver();
        final Resource stored = mock(Resource.class);
        when(stored.getValueMap()).thenReturn(new ValueMapDecorator(Map.of(
            RepositoryKeyStorage.FORMAT_PROPERTY, "secret", RepositoryKeyStorage.ALGORITHM_PROPERTY, HMAC,
            "key", Base64.getEncoder().encodeToString(winner))));
        when(resolver.getResource(KEY_PATH)).thenReturn(null, stored);

        final SecretKey taken = new RepositoryKeyStorage(TestResolverFactory.serving(resolver), OWNER)
            .getSecretKey(NAME, HMAC);

        assertArrayEquals(winner, taken.getEncoded());
    }

    @Test
    void failsWhenNoKeyCanBeStored()
    {
        final RepositoryKeyStorage unwritable = new RepositoryKeyStorage(
            TestResolverFactory.serving(losingResolver()), OWNER);

        assertThrows(KeyUnavailableException.class, () -> unwritable.getSecretKey(NAME, HMAC));
    }

    private RepositoryKeyStorage storageOf(final String owner)
    {
        return new RepositoryKeyStorage(TestResolverFactory.serving(this.context.resourceResolver()), owner);
    }

    private void stored(final String name, final Map<String, Object> encoded)
    {
        final Map<String, Object> properties = new HashMap<>(encoded);
        properties.put(RepositoryKeyStorage.FORMAT_PROPERTY, "secret");
        properties.put(RepositoryKeyStorage.ALGORITHM_PROPERTY, HMAC);
        this.context.create().resource(RepositoryKeyStorage.KEYS_ROOT + "/" + OWNER + "/" + name, properties);
    }

    /** A resolver whose bundle already has a folder, and whose every commit loses to another instance's. */
    private static ResourceResolver losingResolver()
    {
        try {
            final ResourceResolver resolver = mock(ResourceResolver.class);
            final Resource root = mock(Resource.class);
            final Resource folder = mock(Resource.class);
            when(resolver.getResource(RepositoryKeyStorage.KEYS_ROOT)).thenReturn(root);
            when(root.getChild(OWNER)).thenReturn(folder);
            when(resolver.create(eq(folder), eq(NAME), anyMap())).thenReturn(mock(Resource.class));
            doThrow(new PersistenceException("conflict")).when(resolver).commit();
            return resolver;
        } catch (final PersistenceException e) {
            throw new IllegalStateException(e);
        }
    }
}
