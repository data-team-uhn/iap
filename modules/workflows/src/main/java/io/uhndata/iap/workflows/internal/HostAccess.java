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
package io.uhndata.iap.workflows.internal;

import java.security.Principal;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.security.AccessControlList;
import javax.jcr.security.AccessControlManager;
import javax.jcr.security.AccessControlPolicy;
import javax.jcr.security.AccessControlPolicyIterator;
import javax.jcr.security.Privilege;

import org.apache.jackrabbit.api.JackrabbitSession;
import org.apache.jackrabbit.api.security.user.Authorizable;
import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.apache.sling.api.resource.ResourceResolver;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;

import io.uhndata.iap.workflows.models.FlowNode;
import io.uhndata.iap.workflows.models.WorkflowVersion;

/**
 * Turns a workflow's own declarations into read access on the resource it drives.
 *
 * <p>{@link PerformerCheck} authorizes acting. Reading cannot work that way: a listing returns rows, and no engine
 * can run a workflow per row to decide which of them may be seen. Reads stay the repository's business, and this
 * keeps its answer in step with the definition. The definition still declares the policy. Starting an instance
 * materializes it as an access control list.</p>
 *
 * <p>Read goes to the person the instance runs for, and to the performers of every node a token waits on. Those are
 * the user tasks, and the catching events waiting for a message, whose performers send it. Deriving
 * that from {@code performers} rather than declaring readers separately means the two cannot disagree. Access lasts
 * for the life of the instance, not only while a task is open.</p>
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = HostAccess.class)
public class HostAccess
{
    private final Performers performers;

    /**
     * Constructor.
     *
     * @param performers says who the names in a definition stand for
     */
    @Activate
    public HostAccess(@Reference final Performers performers)
    {
        this.performers = performers;
    }

    /**
     * Grants read access on a host resource to everyone its workflow involves.
     *
     * @param resolver the engine's own session
     * @param host the resource the workflow drives
     * @param version the workflow being instantiated
     * @param actor the user the instance is being run for
     * @throws PersistenceException when the access control list cannot be written
     */
    void grantReaders(final ResourceResolver resolver, final Resource host, final WorkflowVersion version,
        final String actor) throws PersistenceException
    {
        final List<String> named = version.getAllFlowNodes().stream()
            .filter(FlowNode::raisesTask)
            .flatMap(node -> node.getPerformers().stream())
            .distinct()
            .collect(Collectors.toList());
        final Set<String> readers = new LinkedHashSet<>();
        readers.add(actor);
        // Special names such as @creator are answered against the host, since an ACL needs real principals
        readers.addAll(this.performers.resolve(named, host));
        grant(resolver, host.getPath(), readers);
    }

    /**
     * Grants read access on a host resource to the people an activity names, such as a group that should see what was
     * submitted once it is, without having seen its drafts. Special names such as {@code @creator} are answered
     * against the host, and a name this deployment does not have is passed over, as for performers.
     *
     * @param resolver the engine's own session
     * @param host the resource to grant on
     * @param names the users, groups or special names to admit
     * @throws PersistenceException when the access control list cannot be written
     */
    public void grantRead(final ResourceResolver resolver, final Resource host, final List<String> names)
        throws PersistenceException
    {
        grant(resolver, host.getPath(), new LinkedHashSet<>(this.performers.resolve(names, host)));
    }

    /**
     * Adds a read entry for each named principal to the resource's access control list.
     *
     * @param resolver the engine's own session
     * @param path the resource to grant on
     * @param principals the principals to admit
     * @throws PersistenceException when the access control list cannot be written
     */
    private static void grant(final ResourceResolver resolver, final String path, final Set<String> principals)
        throws PersistenceException
    {
        final Session session = resolver.adaptTo(Session.class);
        if (!(session instanceof JackrabbitSession)) {
            throw new PersistenceException("The repository cannot be asked who its users are");
        }
        try {
            final AccessControlManager manager = session.getAccessControlManager();
            final AccessControlList acl = listFor(manager, path);
            final Privilege[] read = new Privilege[] {manager.privilegeFromName(Privilege.JCR_READ)};
            for (final String name : principals) {
                final Principal principal = principalOf((JackrabbitSession) session, name);
                if (principal != null) {
                    acl.addAccessControlEntry(principal, read);
                }
            }
            manager.setPolicy(path, acl);
        } catch (final RepositoryException e) {
            throw new PersistenceException("Could not grant read access on " + path, e);
        }
    }

    /**
     * The resource's own access control list, whether it already has one or is getting its first.
     *
     * @param manager the repository's access control manager
     * @param path the resource
     * @return a modifiable list
     * @throws RepositoryException when the policies cannot be read
     */
    private static AccessControlList listFor(final AccessControlManager manager, final String path)
        throws RepositoryException
    {
        for (final AccessControlPolicy policy : manager.getPolicies(path)) {
            if (policy instanceof AccessControlList) {
                return (AccessControlList) policy;
            }
        }
        final AccessControlPolicyIterator applicable = manager.getApplicablePolicies(path);
        while (applicable.hasNext()) {
            final AccessControlPolicy policy = applicable.nextAccessControlPolicy();
            if (policy instanceof AccessControlList) {
                return (AccessControlList) policy;
            }
        }
        throw new RepositoryException("The node at " + path + " cannot hold an access control list");
    }

    /**
     * The principal behind a user or group name.
     *
     * @param session the engine's session
     * @param name the principal's name
     * @return the principal, or {@code null} if there is nobody by that name. A definition may name a group a
     *         given deployment has not created
     * @throws RepositoryException when the user or principal store cannot be read
     */
    private static Principal principalOf(final JackrabbitSession session, final String name)
        throws RepositoryException
    {
        final Authorizable authorizable = session.getUserManager().getAuthorizable(name);
        // A group an identity provider synchronises has a principal and no authorizable
        return authorizable == null ? session.getPrincipalManager().getPrincipal(name) : authorizable.getPrincipal();
    }
}
