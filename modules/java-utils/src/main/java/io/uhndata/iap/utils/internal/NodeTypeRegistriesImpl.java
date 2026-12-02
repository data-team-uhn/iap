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
package io.uhndata.iap.utils.internal;

import org.apache.jackrabbit.oak.plugins.tree.RootProvider;
import org.apache.jackrabbit.oak.plugins.tree.TreeProvider;
import org.apache.jackrabbit.oak.spi.state.NodeState;
import org.jetbrains.annotations.NotNull;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.utils.NodeTypeRegistries;
import io.uhndata.iap.utils.NodeTypeRegistry;

/**
 * Builds each registry on the trees Oak provides, which are how its node type manager reads a repository state.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = NodeTypeRegistries.class)
public class NodeTypeRegistriesImpl implements NodeTypeRegistries
{
    private final RootProvider roots;

    private final TreeProvider trees;

    /**
     * Constructor.
     *
     * @param roots makes the read-only root a registry reads
     * @param trees makes the trees a registry asks about
     */
    @Activate
    public NodeTypeRegistriesImpl(@Reference final RootProvider roots, @Reference final TreeProvider trees)
    {
        this.roots = roots;
        this.trees = trees;
    }

    @Override
    @NotNull
    public NodeTypeRegistry of(@NotNull final NodeState root)
    {
        return new NodeTypeRegistry(this.roots.createReadOnlyRoot(root), this.trees);
    }
}
