# Changelog

## [1.1.0](https://github.com/jacksierkstra/checkr/compare/v1.0.2...v1.1.0) (2027-01-01)


### Features

* add the xsdVersion option and measure XSD 1.1 ([0c915d9](https://github.com/jacksierkstra/checkr/commit/0c915d9085cf0ee37914cab5401303bb204d3ddc))
* **CK-062:** apply the pattern dialect of XSD 1.1 ([86e2248](https://github.com/jacksierkstra/checkr/commit/86e2248c9aa18fb1a38039989da38d494b537e6f))
* **CK-063:** apply the rules for xs:ID and xs:ENTITY of XSD 1.1 ([10948da](https://github.com/jacksierkstra/checkr/commit/10948da416d9f879e66390716dc7ff1dd0a74635))
* **CK-065:** apply identity constraints by XSD 1.1 ([53707b4](https://github.com/jacksierkstra/checkr/commit/53707b463aeddf438bf0c262366fd094c2b3608d))
* **CK-067:** support xs:all as in XSD 1.1 ([0fea3ba](https://github.com/jacksierkstra/checkr/commit/0fea3ba5a709d81e35931142880435d4fc40ab9d))
* **CK-068:** support open content of XSD 1.1 ([1870ac3](https://github.com/jacksierkstra/checkr/commit/1870ac325deeb8536177759da14e0369769c2de2))
* **CK-069:** compare a restriction with its base by the rule of XSD 1.1 ([748623c](https://github.com/jacksierkstra/checkr/commit/748623cf549a65f30bda2d911b8eade18d8e3e5b))
* **CK-070:** compile XPath 2.0 expressions ([3bfbe30](https://github.com/jacksierkstra/checkr/commit/3bfbe30fad047b386141e241a3c45534d543ad98))
* **CK-071:** evaluate XPath 2.0 expressions on typed values ([1429be8](https://github.com/jacksierkstra/checkr/commit/1429be8b1725a83b94a41eeee382b861377b01ee))
* **CK-072:** support xs:assert and xs:assertion ([36a2229](https://github.com/jacksierkstra/checkr/commit/36a222963856f9b140d99c9930f7adcec61731e8))
* **CK-073:** support xs:alternative and inheritable attributes ([ffc1e7d](https://github.com/jacksierkstra/checkr/commit/ffc1e7d56fefdc0084f177a2900a47d606192eca))
* support the attribute and element declarations of XSD 1.1 ([1970ba5](https://github.com/jacksierkstra/checkr/commit/1970ba5d6e34094d732d5bae78b0671d79c20ed7))
* support the simple types of XSD 1.1 ([cbc55bc](https://github.com/jacksierkstra/checkr/commit/cbc55bc1fdb377c1b7de21be4cea70cab66187c9))
* support the wildcards of XSD 1.1 ([422948f](https://github.com/jacksierkstra/checkr/commit/422948f5c7950a8efc88a3968da0e6bd4b4a3903))
* support xs:import with schemas from the caller ([d6888c9](https://github.com/jacksierkstra/checkr/commit/d6888c9ada5283a966a67d8cbbdca60ee45106d7))
* support xs:include with schemas from the caller ([63439aa](https://github.com/jacksierkstra/checkr/commit/63439aa5c458535e6f5602d807638a439cbf15b8))
* support xs:override of XSD 1.1 with schemas from the caller ([e4e1277](https://github.com/jacksierkstra/checkr/commit/e4e1277b7883235b23aec89bf9cb72230f233834))
* support xs:redefine with schemas from the caller ([cef0cb7](https://github.com/jacksierkstra/checkr/commit/cef0cb776d454caf50d6ddbdc69f846299321442))


### Bug Fixes

* compare names in values by their namespace ([403c1aa](https://github.com/jacksierkstra/checkr/commit/403c1aac06c196dad9631b60cb6f6fff1d7b5b61))
* compare wildcards of XSD 1.1 the same in any order of the elements ([be5e3a5](https://github.com/jacksierkstra/checkr/commit/be5e3a5b52567b4fa903b301730006a3a7ba3425))
* give an xs:float in XPath its shortest text ([2d55708](https://github.com/jacksierkstra/checkr/commit/2d55708d870f21d9b3013aa87bd8467775aa87f2))
* give collection(()) in XPath no documents, like collection() ([b82f419](https://github.com/jacksierkstra/checkr/commit/b82f419f5ca54880c9e561ea1282c14a1ec2fc5d))
* treat a list of one item as that item in an XSD 1.1 enumeration ([eb55381](https://github.com/jacksierkstra/checkr/commit/eb553818b6f80e5c8aec4bdf62f57631cf24928c))

## [1.0.2](https://github.com/jacksierkstra/checkr/compare/v1.0.1...v1.0.2) (2026-12-29)


### Bug Fixes

* **CK-055:** treat names that an xs:include or xs:redefine may declare as not loaded ([eb9d219](https://github.com/jacksierkstra/checkr/commit/eb9d219c06ddfcaaec36f717d93dc898a83b2bfa))
* **CK-056:** combine the block of an element and its type in one place ([6c56180](https://github.com/jacksierkstra/checkr/commit/6c5618018d1209c1d1a1d3b0d1f68e35636597f4))

## [1.0.1](https://github.com/jacksierkstra/checkr/compare/v1.0.0...v1.0.1) (2026-12-29)


### Bug Fixes

* publish to npm through trusted publishing ([660d857](https://github.com/jacksierkstra/checkr/commit/660d857c9667f89081b72c0e3925f40de3d95d5e))

## [1.0.0](https://github.com/jacksierkstra/checkr/compare/v0.2.3...v1.0.0) (2026-12-29)


### ⚠ BREAKING CHANGES

* **CK-053:** a schema now gives SCHEMA_INVALID errors, and the document is not validated, when it has an empty `xml:lang`, an `xs:union` with only an annotation, an `xs:anyAttribute` that cannot be combined with that of its base, or a wrong `notQName` or `notNamespace`. Documents with a member of a substitution group that an element in between blocks are rejected too.
* **CK-052:** values that break the lexical rules of their built-in type are rejected. For example, `\w` in a pattern no longer matches `_`, and `xs:anyURI` rejects values such as `:a`, `100%` and `//`.
* **CK-051:** documents that passed by mistake are rejected, such as undeclared elements and attributes under a strict wildcard (the default), invalid values of named list items, union members and simple content, and derivations that a type blocks. A content model that does not fit gives one error for each element name, which can have another code than before.
* **CK-050:** documents with a date, time or duration outside the range facets of its type are rejected.
* **CK-049:** a schema now gives SCHEMA_INVALID errors, and the document is not validated, when a selector or field has an xpath outside the subset of XSD, a keyref has another number of fields than its key, xs:NOTATION is used without an enumeration, an enumeration names a notation that does not exist, or a notation has no public or system.
* **CK-048:** a schema now gives SCHEMA_INVALID errors, and the document is not validated, when a restriction allows content that its base does not. Examples are a required element that becomes optional, a higher maxOccurs, a new element, another order, or a wider xs:any.
* **CK-047:** a schema now gives SCHEMA_INVALID errors, and the document is not validated, when an element can match two particles of a content model, when elements with one name have different types in one content model, or when an xs:all is not the whole content of a type.
* **CK-046:** a schema with an invalid derivation or default value is now rejected.
* **CK-045:** a schema with a facet that its base type does not have, an invalid facet value, a facet given twice, facets that contradict each other or are wider than those of the base, or a change to a fixed facet now gives SCHEMA_INVALID errors and the document is not validated.
* **CK-044:** a schema with a pattern that cannot be run, or that only JavaScript allows (such as lookaheads, (?:a) or \b), now gives SCHEMA_INVALID errors and the document is not validated.
* **CK-043:** a schema with a wrong structure now gives SCHEMA_INVALID errors and the document is not validated. This covers unknown or misplaced elements and attributes, values that are not allowed, minOccurs above maxOccurs, forbidden combinations, an id that is no name or is used twice, and text between elements. Such a schema used to be accepted.
* **CK-042:** a schema that refers to something that does not exist, or that declares a name twice, now gives SCHEMA_INVALID errors and the document is not validated. Such a schema used to be accepted.

### Features

* **CK-004:** Check element values with the shared built-in type rules ([2057e5f](https://github.com/jacksierkstra/checkr/commit/2057e5fd17062cb5f29456e51f3c94452dea8516))
* **CK-007:** Validate nested elements against their inline simpleType ([62cc9b0](https://github.com/jacksierkstra/checkr/commit/62cc9b01de5961e31fa8157b2aaa6802c03aae79))
* **CK-011:** Translate XSD patterns to JavaScript regular expressions ([8b38438](https://github.com/jacksierkstra/checkr/commit/8b38438feafad57efeda798d5c316d6acf49bec4))
* **CK-012:** Keep every facet of a named simple type on elements ([c0989f0](https://github.com/jacksierkstra/checkr/commit/c0989f09ff3dbca6a5353045e799cf14e9e6cbed))
* **CK-014:** Check attributes against their named simple type ([7b0519d](https://github.com/jacksierkstra/checkr/commit/7b0519d35b094404267ad1ff871a6f6a569feced))
* **CK-015:** Validate every alternative of a choice ([019bc19](https://github.com/jacksierkstra/checkr/commit/019bc199475a218339377471f3be2fa3a6ae766d))
* **CK-018:** Keep the occurrence of elements inside a group ([d0ab467](https://github.com/jacksierkstra/checkr/commit/d0ab467de4931f9ac8159991581ff665185d75cd))
* **CK-019:** Keep an xs:choice inside a group a choice ([f4f0dcb](https://github.com/jacksierkstra/checkr/commit/f4f0dcbd4c2d319824de5e188fc1835cafb4143b))
* **CK-021:** Validate a repeated or optional group reference as a unit ([e50b3e7](https://github.com/jacksierkstra/checkr/commit/e50b3e73ca40d62b0db8d88a4ac73818def25055))
* **CK-022:** Apply the field rules of identity constraints ([a1d980e](https://github.com/jacksierkstra/checkr/commit/a1d980efc939ed8e21e1e71f516c650bf2f2c880))
* **CK-023:** Apply identity constraints on local elements and from descendants ([77115d0](https://github.com/jacksierkstra/checkr/commit/77115d027715b4603bafb80afaeac1f7e54e3a4f))
* **CK-027:** Check xsi:type against a declared simple type ([f027549](https://github.com/jacksierkstra/checkr/commit/f02754951c11fc04d2a898986558a3e9a09a0ade))
* **CK-028:** Recognise built-in types under any prefix ([b6f9cbe](https://github.com/jacksierkstra/checkr/commit/b6f9cbe94933300e349dacad961b8c54cc486d02))
* **CK-029:** Treat what is nested in a choice as an alternative of it ([20f1528](https://github.com/jacksierkstra/checkr/commit/20f1528655e9ea240540f12755726a2c44630fc6))
* **CK-030:** Use xsi:type for values, IDs and identity constraints ([0bd71d1](https://github.com/jacksierkstra/checkr/commit/0bd71d1eb848ebad42aa1aaca6358ea66043f8a0))
* **CK-032:** Keep default, fixed and nillable under xsi:type ([ca818b4](https://github.com/jacksierkstra/checkr/commit/ca818b4e0349d5bd56b890e71e312d9b155fce87))
* **CK-033:** Check the value of an empty attribute ([9345094](https://github.com/jacksierkstra/checkr/commit/9345094fe40340f3866143eb69ad2a6b8a5abf54))
* **CK-034:** Look for what a ref names in the target namespace ([a01750a](https://github.com/jacksierkstra/checkr/commit/a01750a2a3e9c863e3b00d94c1e089e134b69b98))
* **CK-035:** Keep the xs:anyAttribute of an attribute group ([9739ef0](https://github.com/jacksierkstra/checkr/commit/9739ef0f1137cae8df2579fcb5f0e00abe9fc038))
* **CK-036:** Accept mixed content in an element of any type ([5d77360](https://github.com/jacksierkstra/checkr/commit/5d7736043875e25e6383fdbf1cef845c0910470d))
* **CK-037:** Validate an optional xs:all as a unit ([516c52a](https://github.com/jacksierkstra/checkr/commit/516c52a481339c4649a55ea662a1bf05c19bca46))
* **CK-039:** Match substitution group members by namespace ([eefc07b](https://github.com/jacksierkstra/checkr/commit/eefc07b0d8cf98c2d8e04b04dd0b7373dc52e2d1))
* **CK-042:** Reject a schema with missing references or duplicate names ([0c39fbc](https://github.com/jacksierkstra/checkr/commit/0c39fbcfe49842463b9ea2599394bc2cc82e8a8a))
* **CK-043:** Reject a schema with a wrong structure ([d6385c9](https://github.com/jacksierkstra/checkr/commit/d6385c9894e5ce291b70640ec363f6dd77b05173))
* **CK-044:** Reject a schema with an invalid pattern ([1999531](https://github.com/jacksierkstra/checkr/commit/19995313692cdd11f9281dadd40f061d4f5c73b1))
* **CK-045:** Reject a schema with facets that do not fit ([830d9ca](https://github.com/jacksierkstra/checkr/commit/830d9cae3f831a793baf3731d11ead8183765956))
* **CK-046:** Reject a schema with an invalid derivation or default value ([c39647f](https://github.com/jacksierkstra/checkr/commit/c39647f0e3fcfb8d2d3155954d5b8ba4ed4a581b))
* **CK-047:** Reject a schema with an ambiguous content model ([c635a6e](https://github.com/jacksierkstra/checkr/commit/c635a6eea1707e36994fe3aa58688613f1533577))
* **CK-048:** Reject a schema with an invalid restriction of a content model ([a0a428f](https://github.com/jacksierkstra/checkr/commit/a0a428fce01fdfc8bada097cbef759285cedda49))
* **CK-049:** Reject a schema with an invalid identity constraint or notation ([896c10b](https://github.com/jacksierkstra/checkr/commit/896c10bfe244129432f047cc2eda18b35151f74b))
* **CK-050:** Apply range facets to dates, times and durations ([bc29cc7](https://github.com/jacksierkstra/checkr/commit/bc29cc7d9300da93aa2264dc09dcc8533e0919d2))
* **CK-051:** Validate documents against the model of the schema checks ([f13cf36](https://github.com/jacksierkstra/checkr/commit/f13cf36b898d6254647063d24fc2c72406d60412))
* **CK-052:** Apply the remaining lexical rules of built-in types ([e9436a1](https://github.com/jacksierkstra/checkr/commit/e9436a12cfca6e09e5a84bebe7662b4b749694fc))
* **CK-053:** Add the last schema checks, and notQName and notNamespace ([60ca99d](https://github.com/jacksierkstra/checkr/commit/60ca99d6fabe6d4cf2f3b7a54640c21522b370c6))


### Bug Fixes

* **CK-002:** make the benchmark script run under ESM ([a3e1bbc](https://github.com/jacksierkstra/checkr/commit/a3e1bbcae14d204af57fe3ab209bc3b44edc0b0a))
* **CK-006:** stop an attribute's inline simpleType from applying to its element ([2fedb1c](https://github.com/jacksierkstra/checkr/commit/2fedb1c39685094a3659ea1d42230c6bab9b5728))
* **CK-008:** validate nested elements against their full inline complexType ([3030f19](https://github.com/jacksierkstra/checkr/commit/3030f19cbec387bf89c71a455e206faec5034072))
* **CK-010:** Make identity constraints work in Node.js ([244ba17](https://github.com/jacksierkstra/checkr/commit/244ba17c1fc3c014d036be676da879fee7a5a34c))
* **CK-017:** Check the list items and union members of attributes ([91a6031](https://github.com/jacksierkstra/checkr/commit/91a60319a53f17266247ef21e91f26507953e51e))
* **CK-020:** Validate a repeated or optional xs:sequence as a unit ([c0dd114](https://github.com/jacksierkstra/checkr/commit/c0dd11401c6e20a1cadd3ed054af171e1c253207))
* **CK-024:** Compare identity constraint values by type ([19dd821](https://github.com/jacksierkstra/checkr/commit/19dd821315476e1eeaea6fc81f3a4043130817d0))
* **CK-025:** Read restriction attributes in full and keep the wildcard of named types ([059579e](https://github.com/jacksierkstra/checkr/commit/059579e41e0da22782e764f4929311bf1dcb36ce))
* **CK-026:** Accept every valid value of a built-in type ([187a8be](https://github.com/jacksierkstra/checkr/commit/187a8be3cdba059a29b88423ee6ef7deeb7d08f5))
* **CK-031:** Reject a field that selects an element without a simple type ([6829141](https://github.com/jacksierkstra/checkr/commit/6829141928c23ab75a98715cdc303bc15d5034cc))
* **CK-038:** Accept an element name that a type declares more than once ([f981f56](https://github.com/jacksierkstra/checkr/commit/f981f5600a6a69ec7ab06983090d7250ea518662))
* **CK-040:** Apply the namespace and processContents of an xs:any ([6f471c2](https://github.com/jacksierkstra/checkr/commit/6f471c25b2568d6bfff46137b3e8aea352b5c2e1))
* **CK-041:** Normalise whitespace of a union by its member type ([b4af771](https://github.com/jacksierkstra/checkr/commit/b4af77192fe6178c5f66859a6193d593ca2a8555))

## [0.2.3](https://github.com/jacksierkstra/checkr/compare/v0.2.2...v0.2.3) (2026-05-19)


### Bug Fixes

* add fallback domparser on node envs. ([dc118de](https://github.com/jacksierkstra/checkr/commit/dc118de674ca949e95fdb07abf3deea1dc334695))
* Merge branch 'main' of github.com:jacksierkstra/checkr ([ec29e1d](https://github.com/jacksierkstra/checkr/commit/ec29e1d71d02eb87aa9e355ca8aaa5e1508c8e8e))
* removed unneccessary build step in prepare. ([ca0c810](https://github.com/jacksierkstra/checkr/commit/ca0c8101d4a0b16783c06f156708bfddcc0e3eea))

## [0.2.2](https://github.com/jacksierkstra/checkr/compare/v0.2.1...v0.2.2) (2026-05-19)


### Bug Fixes

* removed yalc and including sources into the tarball. ([d3a10e7](https://github.com/jacksierkstra/checkr/commit/d3a10e7f92c76ede91c352c4da9ec59455cdbaae))

## [0.2.1](https://github.com/jacksierkstra/checkr/compare/v0.2.0...v0.2.1) (2026-05-19)


### Bug Fixes

* remove old npm publish pipeline. ([84ad7c1](https://github.com/jacksierkstra/checkr/commit/84ad7c1b3f2c06ef0d8fdf918d87a063f84d8a33))

## [0.2.0](https://github.com/jacksierkstra/checkr/compare/v0.1.1...v0.2.0) (2026-05-19)


### Features

* release commit. ([31b5e74](https://github.com/jacksierkstra/checkr/commit/31b5e7482b9fb6fb52ecd5c3c564467316c34e95))

## [0.1.1](https://github.com/jacksierkstra/checkr/compare/v0.1.0...v0.1.1) (2026-05-19)


### Bug Fixes

* trigger npm publish release ([4457449](https://github.com/jacksierkstra/checkr/commit/4457449612e82dda2f10f6c3d6655f619a210e30))

## [0.1.0](https://github.com/jacksierkstra/checkr/compare/0.0.18...v0.1.0) (2026-05-19)


### Features

* add additional xs: built-in type validations ([8350f2f](https://github.com/jacksierkstra/checkr/commit/8350f2f1392e62f6d043ca9f60719a07aaef6412))
* add lexical validation for xs:QName, xs:ID, xs:IDREF, xs:IDREFS, xs:ENTITY, xs:ENTITIES, xs:NOTATION ([8642866](https://github.com/jacksierkstra/checkr/commit/86428665971ef4ea545c1469963a5d62f9f21f7b))
* add list-level facet validation for xs:restriction of xs:list ([36b6e38](https://github.com/jacksierkstra/checkr/commit/36b6e381c3953897f237eaf06cac69635b17533c))
* add missing xs: built-in type validation ([6345fd6](https://github.com/jacksierkstra/checkr/commit/6345fd6650f74afe27d95a7bf33c0f238ce09f15))
* add xs:length, xs:totalDigits, xs:fractionDigits restriction facets ([3749194](https://github.com/jacksierkstra/checkr/commit/37491946563c07ad110dcc8c2c907a54caca7148))
* add xs:list simple type support ([4f24276](https://github.com/jacksierkstra/checkr/commit/4f242768c22ff0d3d81cdfb747d32683412f5192))
* add xs:nillable and xsi:nil support ([22f4def](https://github.com/jacksierkstra/checkr/commit/22f4def50f18608d194cf105c017d73d720efc83))
* add xs:union simple type support ([f5446cc](https://github.com/jacksierkstra/checkr/commit/f5446cc26d5b4b9ec0d0b338783ac69257df95b1))
* **api:** expose sync validate() and async validateAsync() (ADR-019) ([c9b74bf](https://github.com/jacksierkstra/checkr/commit/c9b74bfe88d9bb1510868d19c999192a9a0d1f1d))
* **api:** narrow public exports to Checkr and ValidationResult (ADR-021) ([0b49b43](https://github.com/jacksierkstra/checkr/commit/0b49b43937137b3ae3e18d99a2730d61104c2a79))
* apply attribute default values during validation ([3706e31](https://github.com/jacksierkstra/checkr/commit/3706e31d98dae5804bbbf2a680e9164192fff5ea))
* **build:** ESM-only output (ADR-022) ([69a0c1a](https://github.com/jacksierkstra/checkr/commit/69a0c1a2b1129ceaa57f78b3b86e3a0f057c90fc))
* collect all xs:pattern facets as OR union ([66b3f93](https://github.com/jacksierkstra/checkr/commit/66b3f934cc880f9cdaab6f414e4d3e99d1ea5937))
* enforce xs:any processContents strict/lax/skip ([1d5d494](https://github.com/jacksierkstra/checkr/commit/1d5d494521878dd8af7d5bd5f53b5e59ad314f86))
* enforce xs:any/xs:anyAttribute namespace attribute constraints ([21f8a6e](https://github.com/jacksierkstra/checkr/commit/21f8a6ebf214896f526d6097acf1e39cc1e45b85))
* enforce xs:anyAttribute processContents strict/lax/skip ([aa54cb4](https://github.com/jacksierkstra/checkr/commit/aa54cb4571b62c2d4a5838591d0b4ddd12cd9094))
* enforce xs:pattern on full xs:list value ([834c8fa](https://github.com/jacksierkstra/checkr/commit/834c8fa447d8df4a998547783d1c0ca2b16aff67))
* enforce xs:sequence child element ordering ([d4fdd4f](https://github.com/jacksierkstra/checkr/commit/d4fdd4f2d8b285e12f52e46b4f9aee444b5643f1))
* **errors:** structured ValidationError with codes + throw on programmer errors (ADR-018, ADR-020) ([23f0ede](https://github.com/jacksierkstra/checkr/commit/23f0edefff054918751e5970400f52bd288af809))
* extend attribute constraint validation to all xs: types ([85605f1](https://github.com/jacksierkstra/checkr/commit/85605f1f9c4b6955c6f0aebe8f5be15805c7d15b))
* implement full xs:all semantics (ADR-025) ([5c5922e](https://github.com/jacksierkstra/checkr/commit/5c5922e6cda5f665c934263e371d13b22033b460))
* implement remaining backlog items ([a31553a](https://github.com/jacksierkstra/checkr/commit/a31553a19af9f842d9761c0aa6f9eef2e93d101f))
* implement xs:default and xs:fixed on xs:element ([57e1954](https://github.com/jacksierkstra/checkr/commit/57e1954b87a8cbea06f2fa5d162d9e4835a872aa))
* implement xs:element ref= support ([4db7066](https://github.com/jacksierkstra/checkr/commit/4db70661108f22d4ef4b87a3174b4e93b424abfa))
* implement xs:substitutionGroup support (ADR-027) ([05da1d0](https://github.com/jacksierkstra/checkr/commit/05da1d0160604a9d176ba3a58f2388b86baf1832))
* implement xs:whiteSpace facet normalization ([29308ed](https://github.com/jacksierkstra/checkr/commit/29308ed154624cdf48e63b094858aadf997d42b5))
* implement xsi:type runtime type substitution (XSD 1.0 §2.6.1) ([1c91ab1](https://github.com/jacksierkstra/checkr/commit/1c91ab13ea288cc863f0aaca6f516f847a0df082))
* parse and validate xs:union inline xs:simpleType members ([b3cfa44](https://github.com/jacksierkstra/checkr/commit/b3cfa449fa7feeefad9b7f87e47e9d1280f60169))
* parse mixed attribute from xs:complexContent element ([46f659e](https://github.com/jacksierkstra/checkr/commit/46f659e54544cd9f6cd6523dc4f99bd9e1b0f485))
* parse xs:notation declarations and validate xs:NOTATION attribute values ([6a8c180](https://github.com/jacksierkstra/checkr/commit/6a8c1807003c2bddea491e4c752be15c49c734ac))
* parse xs:simpleContent with extension and restriction ([624deb1](https://github.com/jacksierkstra/checkr/commit/624deb1daa0de96eb0a0bece98913656ffc276b1))
* **parser:** remove @xmldom/xmldom, use native DOMParser (ADR-017) ([7d51e2a](https://github.com/jacksierkstra/checkr/commit/7d51e2af0be37af4ce033f1600b54648c08d2dbc))
* **tooling:** add ESLint + Prettier (ADR-023) ([03077f5](https://github.com/jacksierkstra/checkr/commit/03077f5ec72a6b7e87720d2a765ab76b67cfbccd))
* validate group-level minOccurs/maxOccurs on xs:sequence and xs:choice ([a0eda98](https://github.com/jacksierkstra/checkr/commit/a0eda98ed8eb5e1ff1d7f99428d0503f5bb0ee4a))
* validate numeric facets on xs:attribute inline simpleType restrictions ([6b59725](https://github.com/jacksierkstra/checkr/commit/6b59725daa8a5e0f71971962304fc4b0ea7e6490))
* validate unexpected attributes in XML elements ([818db49](https://github.com/jacksierkstra/checkr/commit/818db4976419060c4ab38507151ed68eba09d9f3))
* validate unexpected child and root elements ([eb9320e](https://github.com/jacksierkstra/checkr/commit/eb9320ee9b95745c6fb1d5bd95e05f9f09d50b54))
* validate xs:complexType mixed content model ([adcd1fd](https://github.com/jacksierkstra/checkr/commit/adcd1fd43febe523dd578d4c3ee34c494e4d97c3))


### Bug Fixes

* apply xs:pattern facet to all simple types, not only xs:string ([df14d5e](https://github.com/jacksierkstra/checkr/commit/df14d5ebe06f06464cc6ad4fd37b544582e64fd8))
* attribute type validation parity across all built-in types ([3a3d1c1](https://github.com/jacksierkstra/checkr/commit/3a3d1c18d04f2891a1fc6a74d43005d20511c357))
* correct xs:decimal, xs:float/double, xs:date, xs:duration, and partial date type validation ([4792b82](https://github.com/jacksierkstra/checkr/commit/4792b829a636b63232204186ef983f4d9e8d9a0a))
* enforce xs:long and xs:unsignedLong value-range bounds ([8e1b243](https://github.com/jacksierkstra/checkr/commit/8e1b24360279d8a2ba602911033a63a4cae13117))
* handle xs:anyType as ur-type restriction base ([0b52bde](https://github.com/jacksierkstra/checkr/commit/0b52bde601455b7b0c3c59288750b18a05fb2583))
* inherit base-type attributes in xs:simpleContent restriction ([68b4c2f](https://github.com/jacksierkstra/checkr/commit/68b4c2fc75b847e09885f4f29dbbb174b2387080))
* resolve all three critical bugs (numeric-facets, occurrence-per-parent, global-simpletype) ([3c6484b](https://github.com/jacksierkstra/checkr/commit/3c6484bf8116523b0fb3aae6292da52d98235cbd))
* resolve xs:attribute ref= against global attribute declarations ([39c2166](https://github.com/jacksierkstra/checkr/commit/39c21660134d8737d4e44bcbcb9e679f3a3ae3ea))
* xs:all order independence and feat: xs:any/xs:anyAttribute wildcard support ([210cd8c](https://github.com/jacksierkstra/checkr/commit/210cd8c27ce2e36847f2a0886c35d724f031f75e))
* xs:complexContent restriction now preserves children and attributes ([cece15c](https://github.com/jacksierkstra/checkr/commit/cece15c2cf94d7923d7a3d75262926e4fb28e6b8))
