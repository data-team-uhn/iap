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

import type { ReactNode } from "react";

import { Box, Typography } from "@mui/material";


import type { DraftedLetter } from "./rebLetter";

// The fonts of the letters reviewers send, as their templates set them, whatever the screen around them uses
const BODY_FONT = "Arial, Helvetica, sans-serif";
const LETTERHEAD_FONT = "\"Times New Roman\", Times, serif";

// A line of a paragraph, such as one of an address
const lines = (all: string[]) => all.map(line => <Box component="span" key={line} sx={{ display: "block" }}>{line}</Box>);

// PRETOTYPE. A letter to the study team as it will print: a white page in either colour scheme, as a document's are,
// in the template's fonts, and what is drawn on it in the light scheme. Its points are the reviewer's issues, which a
// click selects, the one selected tinted. In the letter's own mode, they are changed where they are: the tools for
// the one chosen, or under the pointer, in the page's margin beside it; what was said about it under it; and the
// point given way to its editor while it is changed. The reviewer's own paragraphs, there, are the mode's to show.
export default function LetterPage({ letter, selected, onSelect, pointTools, pointNotes, pointEditor, pointAfter,
  remarks }: {
  letter: DraftedLetter;
  selected?: string;
  onSelect?: (issue: string) => void;
  pointTools?: (issue: string) => ReactNode;
  pointNotes?: (issue: string) => ReactNode;
  pointEditor?: (issue: string) => ReactNode;
  // PRETOTYPE: under every point, chosen or not, such as the study team's answer to it
  pointAfter?: (issue: string) => ReactNode;
  remarks?: ReactNode;
}) {
  return (
    <Box className="light" sx={theme => ({ bgcolor: "common.white", color: "common.black", boxShadow: theme.shadows[4],
      maxWidth: 816, mx: "auto", px: { xs: 3, sm: 9 }, py: { xs: 3, sm: 6 }, fontFamily: BODY_FONT,
      "& p": { m: 0, mb: 2, fontSize: "0.95rem", lineHeight: 1.45 } })}>
      {/* The logo at the top left, as wide as the template has it on the page, the address across from it */}
      {letter.letterhead && (
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2, mb: 3 }}>
          {letter.logo && <Box component="img" src={letter.logo} alt="" sx={{ width: "27%", minWidth: 120 }} />}
          <Box sx={{ flex: 1, textAlign: "right", fontFamily: LETTERHEAD_FONT, color: "grey.600", lineHeight: 1.3 }}>
            {lines(letter.letterhead)}
          </Box>
        </Box>
      )}
      <Box component="p" sx={{ textAlign: letter.letterhead ? "right" : undefined }}>{letter.date}</Box>
      <p>{letter.salutation}</p>
      <Box component="p" sx={{ fontWeight: "bold" }}>
        {lines(letter.re)}
      </Box>
      {letter.opening.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      {/* PRETOTYPE: lists under headings, such as the documents a decision approves */}
      {letter.lists?.map(list => (
        <Box key={list.heading} component="section" sx={{ mb: 2.5 }}>
          <Box component="p" sx={{ fontWeight: "bold", textDecoration: "underline" }}>{list.heading}</Box>
          <Box component="ul" sx={{ m: 0, pl: 3, fontSize: "0.95rem", lineHeight: 1.45, "& li": { mb: 0.75 } }}>
            {list.items.map(item => <li key={item}>{item}</li>)}
          </Box>
        </Box>
      ))}
      {letter.sections.map(section => (
        <Box key={section.heading} component="section" sx={{ mb: 2.5 }}>
          <Box component="p" sx={{ fontWeight: "bold", textDecoration: "underline" }}>{section.heading}</Box>
          {section.points.map(point => {
            const editor = pointEditor?.(point.id);
            const tools = pointTools?.(point.id);
            const chosen = point.id === selected;
            return (
              <Box key={point.id} id={`letter-point-${point.id}`}
                sx={theme => ({ position: "relative", mb: 1.5, mx: -1, px: 1, py: 0.5, borderRadius: 1,
                  scrollMarginTop: 24, bgcolor: chosen ? theme.alpha(theme.palette.issue.main, 0.14) : undefined,
                  ...onSelect && !editor ? { "&:hover": { bgcolor: theme.alpha(theme.palette.issue.main,
                    chosen ? 0.18 : 0.06) } } : {},
                  "&:hover .letter-point-tools, &:focus-within .letter-point-tools": { visibility: "visible" } })}>
                {editor ?? (
                  <Box
                    role={onSelect ? "button" : undefined} tabIndex={onSelect ? 0 : undefined}
                    onClick={() => onSelect?.(point.id)}
                    onKeyDown={event => {
                      if (onSelect && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        onSelect(point.id);
                      }
                    }}
                    sx={{ display: "flex", alignItems: "flex-start", gap: 1, fontSize: "0.95rem", lineHeight: 1.45,
                      cursor: onSelect ? "pointer" : undefined, outline: "none" }}
                  >
                    <Box component="span" sx={{ flexShrink: 0, minWidth: 20 }}>{point.number}.</Box>
                    <span>
                      ({point.label}) {point.about && <i>{point.about}{/[?.!]$/.test(point.about) ? " " : ". "}</i>}
                      {point.text}
                      {point.quote && (
                        <Box component="span" sx={{ display: "block", mt: 0.5, color: "grey.700" }}>
                          The protocol says: &ldquo;{point.quote}&rdquo;
                        </Box>
                      )}
                      {point.citation && (
                        <Box component="span" sx={{ display: "block", mt: 0.5, color: "grey.700", fontStyle: "italic" }}>
                          Reference: {point.citation}
                        </Box>
                      )}
                      {/* PRETOTYPE: followed up, what the study team answered, then what is asked next */}
                      {point.response && (
                        <Box component="span" sx={{ display: "block", mt: 0.75, color: "grey.700" }}>
                          <b>Response:</b> <i>{point.response}</i>
                        </Box>
                      )}
                      {point.followUp && (
                        <Box component="span" sx={{ display: "block", mt: 0.5 }}>
                          <b>Follow-up:</b> {point.followUp}
                        </Box>
                      )}
                    </span>
                  </Box>
                )}
                {/* In the margin beside the point, where the page has room, or over its corner where it has none; joined
                    to the point by its own clear edge, so the pointer keeps them in view on its way over */}
                {tools && !editor && (
                  <Box className="letter-point-tools" sx={{ position: "absolute", top: 0,
                    left: { xs: "auto", sm: "100%" }, right: { xs: 0, sm: "auto" }, pl: { sm: "4px" },
                    visibility: chosen ? "visible" : "hidden" }}>
                    <Box sx={{ display: "flex", flexDirection: { xs: "row", sm: "column" }, bgcolor: "common.white",
                      borderRadius: 1 }}>
                      {tools}
                    </Box>
                  </Box>
                )}
                {!editor && pointAfter?.(point.id)}
                {chosen && !editor && pointNotes?.(point.id)}
              </Box>
            );
          })}
        </Box>
      ))}
      {remarks ?? letter.remarks.map(paragraph => (
        <Box key={paragraph} component="p" sx={{ whiteSpace: "pre-wrap" }}>{paragraph}</Box>
      ))}
      {letter.closing.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      <p>{lines(letter.signature)}</p>
      {letter.signatories?.map(one => (
        <Box component="p" key={`${one.heading} ${one.lines[0]}`}>
          <Box component="span" sx={{ display: "block", fontStyle: "italic" }}>{one.heading}</Box>
          {lines(one.lines)}
        </Box>
      ))}
      {letter.footer && (
        <Typography sx={{ mt: 4, fontFamily: LETTERHEAD_FONT, fontSize: "0.75rem", color: "grey.600",
          textAlign: "center" }}>
          {letter.footer}
        </Typography>
      )}
    </Box>
  );
}
