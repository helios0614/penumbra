# QUESTION v1 golden fixture

`question-v1.fixture.json` is a byte-for-byte copy of
`docs/fixtures/question-v1.fixture.json` from AionHome commit
`c95ecb18b9eabb3e1959b4fa5afcf9568ac332d0`. Its Git blob is
`639bc4c420df70b886864f88c13eddcc0bdf2c2d`. The corresponding upstream
`docs/fixtures/question-v1.schema.json` is in the same commit, with Git blob
`9ad728db5c561dba7b8fef82a2c94397dc14d5bf`.

Penumbra runs 62 cases from this fixture: 14 public message cases, 9 Send
cases, 37 parser cases, and 2 streaming cases. To update the fixture, copy
it from an explicit AionHome commit, update this record and the expected
case counts in the golden suite, then run
`npm test -- src/domain/message/question-golden.test.ts`.
