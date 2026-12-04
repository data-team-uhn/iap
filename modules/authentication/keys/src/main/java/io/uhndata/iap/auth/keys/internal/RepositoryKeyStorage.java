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
import java.security.KeyPair;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

import javax.crypto.SecretKey;

import org.apache.sling.api.resource.LoginException;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.apache.sling.api.resource.ResourceResolverFactory;
import org.apache.sling.api.resource.ValueMap;
import org.osgi.service.component.ComponentContext;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ServiceScope;

import io.uhndata.iap.auth.keys.api.KeyStorage;
import io.uhndata.iap.auth.keys.api.KeyUnavailableException;

/**
 * Keeps each bundle's keys under {@code /jcr:system/iap-keys/<the bundle's symbolic name>}. The service is scoped to
 * the bundle that uses it, so each bundle gets an instance that reaches only its own keys.
 *
 * <p>Two instances can ask for a new key at once. Each generates one, one commit wins, and the other takes the key
 * the winner stored, so every instance ends up with the same key.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = KeyStorage.class, scope = ServiceScope.BUNDLE)
public class RepositoryKeyStorage implements KeyStorage
{
    /** Where every bundle's keys live. */
    static final String KEYS_ROOT = "/jcr:system/iap-keys";

    /** The property telling a secret key from a key pair. */
    static final String FORMAT_PROPERTY = "format";

    /** The property naming what a key was generated for. */
    static final String ALGORITHM_PROPERTY = "algorithm";

    private static final String PRIMARY_TYPE_PROPERTY = "jcr:primaryType";

    private static final String UNSTRUCTURED_TYPE = "nt:unstructured";

    private static final Pattern KEY_NAME_PATTERN = Pattern.compile("[A-Za-z0-9-]+");

    /** Losing to another instance that also stored the bundle's first key, the second try finds its folder. */
    private static final int STORE_ATTEMPTS = 2;

    private final ResourceResolverFactory resolverFactory;

    private final String owner;

    /**
     * Serves the bundle that asked for this instance.
     *
     * @param resolverFactory supplies the service user that reads and stores keys
     * @param context names the bundle using this instance
     */
    @Activate
    public RepositoryKeyStorage(@Reference final ResourceResolverFactory resolverFactory,
        final ComponentContext context)
    {
        this(resolverFactory, context.getUsingBundle().getSymbolicName());
    }

    /**
     * Serves the keys of one bundle.
     *
     * @param resolverFactory supplies the service user that reads and stores keys
     * @param owner the symbolic name of the bundle whose keys these are
     */
    RepositoryKeyStorage(final ResourceResolverFactory resolverFactory, final String owner)
    {
        this.resolverFactory = resolverFactory;
        this.owner = owner;
    }

    @Override
    public SecretKey getSecretKey(final String name, final String algorithm) throws KeyUnavailableException
    {
        return get(name, algorithm, new SecretKeyFormat());
    }

    @Override
    public KeyPair getKeyPair(final String name, final String algorithm) throws KeyUnavailableException
    {
        return get(name, algorithm, new KeyPairFormat());
    }

    private <K> K get(final String name, final String algorithm, final KeyFormat<K> format)
        throws KeyUnavailableException
    {
        if (!KEY_NAME_PATTERN.matcher(name).matches()) {
            throw new IllegalArgumentException("A key name holds only ASCII letters, digits and dashes: " + name);
        }
        try (ResourceResolver resolver = this.resolverFactory.getServiceResourceResolver(null)) {
            return readOrStore(resolver, name, algorithm, format);
        } catch (final LoginException e) {
            throw new KeyUnavailableException("The key store's service user cannot log in", e);
        } catch (final GeneralSecurityException e) {
            throw new KeyUnavailableException("The key " + path(name) + " cannot be generated or decoded", e);
        }
    }

    private <K> K readOrStore(final ResourceResolver resolver, final String name, final String algorithm,
        final KeyFormat<K> format) throws GeneralSecurityException, KeyUnavailableException
    {
        PersistenceException lost = null;
        for (int attempt = 0; attempt < STORE_ATTEMPTS; ++attempt) {
            final Resource stored = resolver.getResource(path(name));
            if (stored != null) {
                return read(stored, algorithm, format);
            }
            try {
                return store(resolver, name, algorithm, format);
            } catch (final PersistenceException e) {
                // Another instance committed first; what it stored is read on the next pass
                lost = e;
                resolver.revert();
                resolver.refresh();
            }
        }
        throw new KeyUnavailableException("The key " + path(name) + " cannot be stored", lost);
    }

    private <K> K read(final Resource stored, final String algorithm, final KeyFormat<K> format)
        throws GeneralSecurityException, KeyUnavailableException
    {
        final ValueMap properties = stored.getValueMap();
        if (!format.name().equals(properties.get(FORMAT_PROPERTY, String.class))
            || !algorithm.equals(properties.get(ALGORITHM_PROPERTY, String.class))) {
            throw new KeyUnavailableException("The key " + stored.getPath() + " is stored as a "
                + properties.get(FORMAT_PROPERTY, String.class) + " for "
                + properties.get(ALGORITHM_PROPERTY, String.class) + ", not as a " + format.name() + " for "
                + algorithm);
        }
        return format.decode(properties, algorithm);
    }

    private <K> K store(final ResourceResolver resolver, final String name, final String algorithm,
        final KeyFormat<K> format) throws GeneralSecurityException, PersistenceException, KeyUnavailableException
    {
        final K key = format.generate(algorithm);
        final Map<String, Object> properties = new HashMap<>(format.encode(key));
        properties.put(PRIMARY_TYPE_PROPERTY, UNSTRUCTURED_TYPE);
        properties.put(FORMAT_PROPERTY, format.name());
        properties.put(ALGORITHM_PROPERTY, algorithm);
        resolver.create(ownerFolder(resolver), name, properties);
        resolver.commit();
        return key;
    }

    private Resource ownerFolder(final ResourceResolver resolver) throws PersistenceException, KeyUnavailableException
    {
        final Resource root = resolver.getResource(KEYS_ROOT);
        if (root == null) {
            throw new KeyUnavailableException(KEYS_ROOT + " cannot be read: repoinit did not create it, or the key"
                + " store's service user may not read it");
        }
        final Resource folder = root.getChild(this.owner);
        return folder != null ? folder
            : resolver.create(root, this.owner, Map.of(PRIMARY_TYPE_PROPERTY, UNSTRUCTURED_TYPE));
    }

    private String path(final String name)
    {
        return KEYS_ROOT + "/" + this.owner + "/" + name;
    }
}
