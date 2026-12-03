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
package io.uhndata.iap.utils.testing;

import java.io.IOException;
import java.io.StringReader;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.SimpleCredentials;

import org.apache.jackrabbit.api.JackrabbitRepository;
import org.apache.jackrabbit.commons.cnd.CndImporter;
import org.apache.jackrabbit.commons.cnd.ParseException;
import org.apache.jackrabbit.oak.Oak;
import org.apache.jackrabbit.oak.jcr.Jcr;
import org.apache.jackrabbit.oak.plugins.memory.MemoryNodeStore;
import org.apache.jackrabbit.oak.plugins.tree.impl.RootProviderService;
import org.apache.jackrabbit.oak.plugins.tree.impl.TreeProviderService;
import org.apache.jackrabbit.oak.spi.state.NodeBuilder;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.jetbrains.annotations.NotNull;

import io.uhndata.iap.utils.NodeTypeRegistries;
import io.uhndata.iap.utils.internal.NodeTypeRegistriesImpl;

/**
 * Node type registries as Oak builds them, for code that reads {@code /jcr:system/jcr:nodeTypes} from node states.
 * A registry holds Oak's built-in types and the ones a CND declares, with everything Oak stores for each, so the code
 * under test reads what it would read in a running repository.
 *
 * <p>Registering takes a repository of its own, so each CND is registered once and its registry reused. A registry
 * is an immutable node state, and every test can share it.</p>
 *
 * <p>A module's tests use it through the {@code iap-java-utils} test jar, and declare {@code oak-jcr},
 * {@code oak-core} and {@code jackrabbit-jcr-commons} for it.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
public final class RegisteredNodeTypes
{
    private static final String JCR_SYSTEM = "jcr:system";

    private static final String JCR_NODE_TYPES = "jcr:nodeTypes";

    private static final Map<String, NodeState> REGISTRIES = new ConcurrentHashMap<>();

    private RegisteredNodeTypes()
    {
        // Utility class, no instances allowed
    }

    /**
     * Gives a repository the node type registry Oak builds from a CND, in place of any it had.
     *
     * @param root the repository root builder
     * @param cnd the node types to register, besides Oak's built-in ones
     */
    public static void register(@NotNull final NodeBuilder root, @NotNull final String cnd)
    {
        root.child(JCR_SYSTEM).setChildNode(JCR_NODE_TYPES, REGISTRIES.computeIfAbsent(cnd,
            RegisteredNodeTypes::registryOf));
    }

    /**
     * What gives the code under test its registries, built on Oak's own trees, as in a running repository.
     *
     * @return a registry for any repository state
     */
    @NotNull
    public static NodeTypeRegistries registries()
    {
        return new NodeTypeRegistriesImpl(new RootProviderService(), new TreeProviderService());
    }

    private static NodeState registryOf(final String cnd)
    {
        final MemoryNodeStore store = new MemoryNodeStore();
        final JackrabbitRepository repository = (JackrabbitRepository) new Jcr(new Oak(store)).createRepository();
        try {
            final Session session = repository.login(new SimpleCredentials("admin", "admin".toCharArray()));
            try {
                CndImporter.registerNodeTypes(new StringReader(cnd), session);
            } finally {
                session.logout();
            }
        } catch (final RepositoryException | ParseException | IOException e) {
            throw new IllegalStateException("The node types could not be registered", e);
        } finally {
            repository.shutdown();
        }
        return store.getRoot().getChildNode(JCR_SYSTEM).getChildNode(JCR_NODE_TYPES);
    }
}
