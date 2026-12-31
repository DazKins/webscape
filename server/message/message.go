package message

import (
	"encoding/json"
)

type Message struct {
	StreamID string          `json:"streamId,omitempty"`
	Metadata MessageMetadata `json:"metadata"`
	Data     any             `json:"data"`
}

type messageDto struct {
	StreamID string             `json:"streamId,omitempty"`
	Metadata messageMetadataDto `json:"metadata"`
	Data     any                `json:"data"`
}

func newMessage(typ MessageType, data any) Message {
	return Message{
		Metadata: NewMessageMetadata(typ),
		Data:     data,
	}
}

func (m *Message) ToDto() messageDto {
	return messageDto{
		StreamID: m.StreamID,
		Metadata: m.Metadata.ToDto(),
		Data:     m.Data,
	}
}

func (m *Message) Marshal() string {
	return string(m.MarshalBytes())
}

func (m *Message) MarshalBytes() []byte {
	data, err := json.Marshal(m.ToDto())
	if err != nil {
		panic(err)
	}
	return data
}
