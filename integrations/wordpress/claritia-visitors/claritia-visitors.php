<?php
/**
 * Plugin Name:       Claritia Visitors
 * Plugin URI:        https://tryclaritia.com
 * Description:       See who visits your site in Claritia. Adds Claritia's tag to the head of every page once your site key is set, under Settings, Claritia Visitors.
 * Version:           1.0.0
 * Requires at least: 5.6
 * Requires PHP:      7.4
 * Author:            Claritia
 * License:           GPL-2.0-or-later
 * Text Domain:       claritia-visitors
 *
 * Prints the same tag as Visitors' setup (src/lib/visitors/install.ts, tagFor). Tia sets the key through the REST API
 * (POST /wp-json/wp/v2/settings { claritia_site_key }) after installing this plugin, so the setting is shown in REST
 * and only people who can manage options may change it. A key that isn't a site address prints nothing.
 */

if (!defined('ABSPATH') && !defined('CLARITIA_TEST')) {
	exit;
}

const CLARITIA_VISITORS_SRC = 'https://app.tryclaritia.com/f/embed.js';

/** A site key as Claritia gives it: a domain, lower case. Anything else reads as empty. */
function claritia_visitors_clean_key($key) {
	$key = strtolower(trim((string) $key));
	return preg_match('/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/', $key) ? $key : '';
}

/** The tag for a key, or nothing. */
function claritia_visitors_tag($key) {
	$key = claritia_visitors_clean_key($key);
	if ($key === '') {
		return '';
	}
	return '<script defer src="' . CLARITIA_VISITORS_SRC . '" data-site="' . htmlspecialchars($key, ENT_QUOTES, 'UTF-8') . '"></script>' . "\n";
}

function claritia_visitors_head() {
	echo claritia_visitors_tag(get_option('claritia_site_key', '')); // phpcs:ignore WordPress.Security.EscapeOutput -- built and escaped above.
}

function claritia_visitors_settings() {
	register_setting('claritia_visitors', 'claritia_site_key', array(
		'type'              => 'string',
		'description'       => 'Claritia Visitors site key',
		'sanitize_callback' => 'claritia_visitors_clean_key',
		'show_in_rest'      => true,
		'default'           => '',
	));
}

function claritia_visitors_settings_page() {
	add_settings_section('claritia_visitors_main', '', '__return_false', 'claritia-visitors');
	add_settings_field('claritia_site_key', 'Site key', function () {
		printf('<input type="text" name="claritia_site_key" value="%s" class="regular-text" placeholder="acme.com" />', esc_attr(get_option('claritia_site_key', '')));
	}, 'claritia-visitors', 'claritia_visitors_main');
}

function claritia_visitors_menu() {
	add_options_page('Claritia Visitors', 'Claritia Visitors', 'manage_options', 'claritia-visitors', function () {
		echo '<div class="wrap"><h1>Claritia Visitors</h1><form method="post" action="options.php">';
		settings_fields('claritia_visitors');
		do_settings_sections('claritia-visitors');
		submit_button();
		echo '</form></div>';
	});
}

if (function_exists('add_action')) {
	add_action('wp_head', 'claritia_visitors_head', 1);
	// On init, so the REST API sees the setting as well as the settings page.
	add_action('init', 'claritia_visitors_settings');
	add_action('admin_init', 'claritia_visitors_settings_page');
	add_action('admin_menu', 'claritia_visitors_menu');
}
