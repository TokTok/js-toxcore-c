import { addon } from "./native.ts";

/** The size in bytes of each kind of key, ID and address. */
export const {
  PUBLIC_KEY_SIZE,
  SECRET_KEY_SIZE,
  DHT_ID_SIZE,
  CONFERENCE_ID_SIZE,
  NOSPAM_SIZE,
  ADDRESS_SIZE,
  HASH_SIZE,
  FILE_ID_SIZE,
  GROUP_CHAT_ID_SIZE,
  GROUP_PEER_PUBLIC_KEY_SIZE,
} = addon.constants;

/**
 * The longest texts and packets toxcore takes, in bytes. Longer ones throw the
 * `TOO_LONG` error of the function.
 */
export const {
  MAX_NAME_LENGTH,
  MAX_STATUS_MESSAGE_LENGTH,
  MAX_FRIEND_REQUEST_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_CUSTOM_PACKET_LENGTH,
  MAX_FILENAME_LENGTH,
  MAX_HOSTNAME_LENGTH,
  GROUP_MAX_TOPIC_LENGTH,
  GROUP_MAX_PART_LENGTH,
  GROUP_MAX_MESSAGE_LENGTH,
  GROUP_MAX_CUSTOM_LOSSY_PACKET_LENGTH,
  GROUP_MAX_CUSTOM_LOSSLESS_PACKET_LENGTH,
  GROUP_MAX_GROUP_NAME_LENGTH,
  GROUP_MAX_PASSWORD_LENGTH,
} = addon.constants;
