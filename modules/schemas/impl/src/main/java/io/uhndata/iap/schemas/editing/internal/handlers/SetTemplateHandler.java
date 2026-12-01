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
package io.uhndata.iap.schemas.editing.internal.handlers;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.apache.sling.api.resource.PersistenceException;
import org.apache.sling.api.resource.Resource;
import org.osgi.service.component.annotations.Activate;
import org.osgi.service.component.annotations.Component;
import org.osgi.service.component.annotations.Reference;
import org.osgi.service.component.annotations.ReferenceCardinality;
import org.osgi.service.component.annotations.ReferencePolicyOption;

import io.uhndata.iap.documents.generation.api.DocumentGenerator;
import io.uhndata.iap.documents.generation.api.GeneratedDocument;
import io.uhndata.iap.schemas.models.DocumentRequirement;
import io.uhndata.iap.schemas.models.Requirement;
import io.uhndata.iap.utils.UploadTypes;
import io.uhndata.iap.utils.VersioningUtils;
import io.uhndata.iap.workflows.api.EventAttachment;
import io.uhndata.iap.workflows.api.InvalidPayloadException;
import io.uhndata.iap.workflows.api.WorkflowDefinitionException;
import io.uhndata.iap.workflows.api.WorkflowException;
import io.uhndata.iap.workflows.spi.Payloads;
import io.uhndata.iap.workflows.spi.ServiceTaskHandler;
import io.uhndata.iap.workflows.spi.WorkflowTaskContext;

/**
 * Gives the target document requirement the file the event uploads, replacing any it had, as the child the activity
 * names: its {@code template}, a blank submitters start from, or its {@code generationTemplate}, the {@code .docx} the
 * platform fills in, which makes the document {@link DocumentRequirement#isGenerated() generated}. Removing either
 * needs no handler of its own: {@code replaceContent} with no content does it.
 *
 * @version $Id$
 * @since 0.1.0
 */
@Component(service = ServiceTaskHandler.class)
public class SetTemplateHandler implements ServiceTaskHandler
{
    /** The name activities use to point at this handler. */
    public static final String HANDLER_NAME = "setTemplate";

    /** The payload entry carrying the file. */
    static final String FILE_PARAMETER = "file";

    /** The activity property naming which child the file goes to. */
    static final String CHILD_PARAMETER = "child";

    private static final long BYTES_PER_MEGABYTE = 1024L * 1024;

    /**
     * The largest blank: what a submitter may upload, since a blank is filled in and sent back. A template to
     * generate from is held to the generator's own limit instead.
     */
    static final long MAX_BLANK_BYTES = 50L * BYTES_PER_MEGABYTE;

    /** Whose limit a template to generate from is held to; none where generation is not set up. */
    private final DocumentGenerator generator;

    /**
     * Create the handler.
     *
     * @param generator what fills the templates in, if anything does
     */
    @Activate
    public SetTemplateHandler(
        @Reference(cardinality = ReferenceCardinality.OPTIONAL, policyOption = ReferencePolicyOption.GREEDY)
        final DocumentGenerator generator)
    {
        this.generator = generator;
    }

    @Override
    public String getName()
    {
        return HANDLER_NAME;
    }

    @Override
    public void execute(final WorkflowTaskContext context) throws WorkflowException, PersistenceException
    {
        final Resource target = context.getTarget();
        // The model registers as a Requirement, which picks the subtype by resource type
        if (!target.isResourceType(DocumentRequirement.RESOURCE_TYPE)
            || !(target.adaptTo(Requirement.class) instanceof final DocumentRequirement requirement)) {
            throw new WorkflowDefinitionException("The " + HANDLER_NAME + " handler does not serve "
                + target.getResourceType());
        }
        final String child = child(context);
        final boolean toGenerateFrom = DocumentRequirement.GENERATION_TEMPLATE_CHILD.equals(child);
        final EventAttachment file = Payloads.attachment(context.getEvent(), FILE_PARAMETER);
        if (file == null) {
            throw new InvalidPayloadException("No file was uploaded");
        }
        final long limit = toGenerateFrom && this.generator != null ? this.generator.getMaxTemplateBytes()
            : MAX_BLANK_BYTES;
        if (file.getSize() > limit) {
            // The file rounded up and the limit down, so a file just over the limit does not read as being at it
            throw new InvalidPayloadException("That file is " + megabytes(file.getSize(), RoundingMode.CEILING)
                + " MB, and a template can be at most " + megabytes(limit, RoundingMode.FLOOR) + " MB");
        }
        final String mimeType = Objects.requireNonNullElse(UploadTypes.of(file.getMimeType(), file.getFileName()),
            UploadTypes.GENERIC_TYPE);
        // Refused now rather than when the version is published, where GeneratedDocumentCheck would
        if (toGenerateFrom && !GeneratedDocument.DOCX_MIME_TYPE.equals(mimeType)) {
            throw new InvalidPayloadException("A template " + requirement.getLabel()
                + " is generated from has to be a Word (.docx) file");
        }
        VersioningUtils.checkOut(target);
        write(Objects.requireNonNull(target.adaptTo(Node.class), "A requirement is always backed by a JCR node"),
            child, file, mimeType);
    }

    /**
     * Which child the activity stores the file as.
     *
     * @param context the executing task's context
     * @return {@code template} or {@code generationTemplate}
     * @throws WorkflowDefinitionException when the activity names neither
     */
    private static String child(final WorkflowTaskContext context) throws WorkflowDefinitionException
    {
        final Object child = context.getActivity().get(CHILD_PARAMETER);
        if (DocumentRequirement.TEMPLATE_CHILD.equals(child) || DocumentRequirement.GENERATION_TEMPLATE_CHILD.equals(
            child)) {
            return (String) child;
        }
        throw new WorkflowDefinitionException("The activity " + context.getActivity().getPath() + " must name the "
            + CHILD_PARAMETER + " to store the file as: " + DocumentRequirement.TEMPLATE_CHILD + " or "
            + DocumentRequirement.GENERATION_TEMPLATE_CHILD);
    }

    /**
     * Replaces the template with the uploaded file.
     *
     * <p>Written through the JCR API rather than the resolver, because streaming into the {@code jcr:data} binary is
     * what keeps the file out of the heap.</p>
     *
     * @param requirement the requirement's node
     * @param child the child to store it as
     * @param file the uploaded file
     * @param mimeType its type, as {@link UploadTypes} reads it
     * @throws PersistenceException when the file cannot be stored
     */
    private static void write(final Node requirement, final String child, final EventAttachment file,
        final String mimeType) throws PersistenceException
    {
        try (InputStream bytes = file.openStream()) {
            if (requirement.hasNode(child)) {
                requirement.getNode(child).remove();
            }
            final Node template = requirement.addNode(child, "nt:file");
            final Node content = template.addNode("jcr:content", "nt:resource");
            content.setProperty("jcr:data", requirement.getSession().getValueFactory().createBinary(bytes));
            // jcr:mimeType controls the publish check, and is also used to add an extension to the
            // template file (which does not normally have an extension on it)
            content.setProperty("jcr:mimeType", mimeType);
        } catch (final RepositoryException | IOException e) {
            throw new PersistenceException("Could not store the template", e);
        }
    }

    /**
     * A size in megabytes to one decimal place, with no decimal when it is a whole number.
     *
     * @param bytes the size
     * @param rounding which way to round
     * @return the size, e.g. {@code 10} or {@code 2.5}
     */
    private static String megabytes(final long bytes, final RoundingMode rounding)
    {
        return BigDecimal.valueOf(bytes).divide(BigDecimal.valueOf(BYTES_PER_MEGABYTE), 1, rounding)
            .stripTrailingZeros().toPlainString();
    }
}
